import asyncio
import json
import re
from typing import Any, Type, TypeVar
import httpx
from pydantic import BaseModel, ValidationError

from app.core.config import get_settings

T = TypeVar("T", bound=BaseModel)


class AIConfigurationError(RuntimeError):
    """Raised when no LLM provider API key is configured."""


class AIProviderError(RuntimeError):
    """Raised when an external LLM request fails or returns invalid structured JSON."""


def _strip_json_fences(raw: str) -> str:
    cleaned = raw.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned, re.IGNORECASE)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    return cleaned


class LLMClient:
    """Configurable async LLM client supporting Gemini, OpenAI, and OpenAI-compatible APIs."""

    def __init__(
        self,
        override_key: str | None = None,
        override_provider: str | None = None,
        override_model: str | None = None,
    ):
        self.settings = get_settings()
        provider, api_key = self.settings.resolve_llm_key(override_key, override_provider)
        self.provider = provider
        self.api_key = api_key
        self.model = (override_model or self.settings.llm_model).strip()
        if self.provider == "gemini" and self.model in {"gemini-2.5-flash", "gemini-2.5-pro", ""}:
            self.model = "gemini-flash-latest"
        if self.provider == "openai" and self.model.startswith("gemini"):
            self.model = "gpt-4o-mini"

    def is_configured(self) -> bool:
        return bool(self.api_key)

    async def generate_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        response_schema: Type[T],
        temperature: float = 0.3,
    ) -> T:
        if not self.api_key:
            raise AIConfigurationError(
                "LLM API credentials are not configured. Set GEMINI_API_KEY or OPENAI_API_KEY in .env, "
                "or provide a session key in Settings -> AI Provider."
            )

        schema_json = json.dumps(response_schema.model_json_schema(), indent=2)
        strict_system = (
            f"{system_prompt}\n\n"
            "CRITICAL OUTPUT CONTRACT:\n"
            "- Return ONLY valid JSON matching the JSON Schema below.\n"
            "- Do NOT include markdown prose before or after the JSON.\n"
            f"JSON Schema:\n{schema_json}"
        )

        if self.provider == "gemini":
            raw_text = await self._call_gemini(strict_system, user_prompt, temperature)
        elif self.provider in ("openai", "openai_compatible"):
            raw_text = await self._call_openai_compatible(
                strict_system, user_prompt, temperature
            )
        else:
            raise AIConfigurationError(f"Unsupported LLM_PROVIDER: {self.provider}")

        cleaned = _strip_json_fences(raw_text)
        try:
            parsed = json.loads(cleaned)
        except json.JSONDecodeError as exc:
            raise AIProviderError(f"LLM returned malformed JSON: {exc}") from exc

        try:
            return response_schema.model_validate(parsed)
        except ValidationError as exc:
            raise AIProviderError(f"LLM JSON failed schema validation: {exc}") from exc

    async def _post_json_with_retry(
        self,
        url: str,
        headers: dict[str, str],
        payload: dict[str, Any],
        provider_label: str,
    ) -> dict[str, Any]:
        """Post JSON payload with single retry on transient HTTP/network/timeout errors."""
        last_exc: Exception | None = None
        timeout = max(float(self.settings.llm_timeout_seconds or 45), 15.0)
        async with httpx.AsyncClient(timeout=timeout) as client:
            for attempt in range(2):
                try:
                    resp = await client.post(url, headers=headers, json=payload)
                    if resp.status_code in {429, 500, 502, 503, 504} and attempt == 0:
                        await asyncio.sleep(0.9)
                        continue
                    if resp.status_code >= 400:
                        raise AIProviderError(
                            f"{provider_label} API error ({resp.status_code}): {resp.text[:400]}"
                        )
                    return resp.json()
                except (httpx.TimeoutException, httpx.TransportError) as exc:
                    last_exc = exc
                    if attempt == 0:
                        await asyncio.sleep(0.9)
                        continue
                    raise AIProviderError(
                        f"{provider_label} request failed ({exc.__class__.__name__}): {exc}"
                    ) from exc
                except ValueError as exc:
                    raise AIProviderError(
                        f"{provider_label} returned non-JSON response: {exc}"
                    ) from exc
        raise AIProviderError(f"{provider_label} request failed: {last_exc}")

    async def _call_gemini(
        self, system_prompt: str, user_prompt: str, temperature: float
    ) -> str:
        fallback_order = [
            self.model,
            "gemini-flash-lite-latest",
            "gemini-3-flash-preview",
            "gemini-flash-latest",
        ]
        models_to_try: list[str] = []
        for m in fallback_order:
            if m and m not in models_to_try:
                models_to_try.append(m)

        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": temperature,
                "responseMimeType": "application/json",
            },
        }
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self.api_key,
        }

        last_err: AIProviderError | None = None
        for idx, candidate_model in enumerate(models_to_try):
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{candidate_model}:generateContent"
            )
            try:
                data = await self._post_json_with_retry(url, headers, payload, "Gemini")
                try:
                    return data["candidates"][0]["content"]["parts"][0]["text"]
                except (KeyError, IndexError, TypeError) as exc:
                    raise AIProviderError(f"Unexpected Gemini response payload: {data}") from exc
            except AIProviderError as exc:
                last_err = exc
                msg = str(exc)
                retryable_across_models = any(
                    marker in msg for marker in ("(429)", "(404)", "(503)", "Timeout")
                )
                if retryable_across_models and idx < len(models_to_try) - 1:
                    continue
                raise
        raise last_err or AIProviderError("Gemini request failed across available models.")

    async def _call_openai_compatible(
        self, system_prompt: str, user_prompt: str, temperature: float
    ) -> str:
        base_url = (
            self.settings.llm_base_url.rstrip("/")
            if self.settings.llm_base_url
            else "https://api.openai.com/v1"
        )
        url = f"{base_url}/chat/completions"
        payload = {
            "model": self.model,
            "temperature": temperature,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self.api_key}",
        }
        data = await self._post_json_with_retry(url, headers, payload, "LLM")
        try:
            return data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise AIProviderError(f"Unexpected OpenAI-compatible payload: {data}") from exc
