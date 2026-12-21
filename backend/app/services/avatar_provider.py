from abc import ABC, abstractmethod
import base64
from typing import Any
import httpx

from app.core.config import get_settings


INTERVIEWER_PROFILES = [
    {
        "id": "male-hr",
        "name": "Vikram Menon",
        "role": "Senior HR Director",
        "gender": "male",
        "specialty": "HR & Leadership (Default)",
        "default_personality": "hr",
        "voice_gender": "male",
        "attire": "Formal Navy-Blue Tailored Suit & Crisp White Shirt",
        "tagline": "Professional Indian corporate HR leader focused on confident communication, values, and project clarity.",
        "room_theme": "Executive Glass Boardroom",
    },
    {
        "id": "female-hr",
        "name": "Ananya Iyer",
        "role": "Lead Campus Talent Partner",
        "gender": "female",
        "specialty": "HR & Behavioural",
        "default_personality": "hr",
        "voice_gender": "female",
        "attire": "Formal Midnight Blazer & White Collared Shirt",
        "tagline": "Warm, observant HR interviewer focused on communication, teamwork, and culture fit.",
        "room_theme": "Warm Executive Suite",
    },
    {
        "id": "male-tech",
        "name": "Arjun Deshmukh",
        "role": "Staff Systems Architect",
        "gender": "male",
        "specialty": "Technical & System Design",
        "default_personality": "technical",
        "voice_gender": "male",
        "attire": "Modern Charcoal Suit & Dark Crewneck",
        "tagline": "Practical engineering interviewer probing architecture, databases, APIs, and code tradeoffs.",
        "room_theme": "Engineering Studio",
    },
    {
        "id": "female-tech",
        "name": "Dr. Priya Nair",
        "role": "Principal AI & Engineering Lead",
        "gender": "female",
        "specialty": "Deep Tech & Problem-Solving",
        "default_personality": "strict",
        "voice_gender": "female",
        "attire": "Structured Plum Blazer & White Blouse",
        "tagline": "Sharp, analytical interviewer testing deep fundamentals, edge cases, and optimization.",
        "room_theme": "Tech Research Lab",
    },
]

INTERVIEWER_PERSONALITIES = {
    "hr": {
        "id": "hr",
        "label": "HR Interviewer",
        "description": "Friendly, professional, conversational, interested in the student's background and STAR behavioural stories.",
        "prompt_guidance": "Speak warmly and conversationally. Show genuine curiosity about the student's background, projects, teamwork, and motivation.",
    },
    "technical": {
        "id": "technical",
        "label": "Technical Interviewer",
        "description": "Serious yet approachable; evaluates practical system design, code concepts, and real-world tradeoffs.",
        "prompt_guidance": "Maintain a professional, approachable engineering tone. Probe practical understanding, architecture decisions, and real-world debugging.",
    },
    "strict": {
        "id": "strict",
        "label": "Strict Interviewer",
        "description": "Formal, challenging, probes edge cases deeply and tests high-pressure problem-solving.",
        "prompt_guidance": "Be formal, concise, and rigorous. Challenge vague statements immediately and ask deeper follow-ups on edge cases and complexity.",
    },
    "friendly": {
        "id": "friendly",
        "label": "Friendly Interviewer",
        "description": "Encouraging, supportive, helps candidates feel comfortable while gently guiding deeper thinking.",
        "prompt_guidance": "Be encouraging and supportive. Acknowledge effort warmly and offer natural conversational bridges to help the candidate articulate their best thinking.",
    },
}


class AvatarProviderError(RuntimeError):
    """Raised when an external photorealistic avatar API fails."""


class BaseAvatarProvider(ABC):
    provider_name: str = "none"

    @abstractmethod
    def is_configured(self) -> bool:
        ...

    @abstractmethod
    async def create_session(
        self,
        *,
        profile: dict[str, Any],
        personality: dict[str, Any],
        system_prompt: str,
        session_id: str,
    ) -> dict[str, Any]:
        ...

    async def exchange_sdp(self, stream_id: str, answer_sdp: dict[str, Any], provider_session_id: str = "") -> dict[str, Any]:
        return {"ok": True}

    async def exchange_ice(
        self,
        stream_id: str,
        candidate: str,
        sdp_mid: str | None = None,
        sdp_m_line_index: int | None = None,
        provider_session_id: str = "",
    ) -> dict[str, Any]:
        return {"ok": True}

    async def speak(self, stream_id: str, text: str, provider_session_id: str = "") -> dict[str, Any]:
        return {"ok": True}

    async def close_session(self, stream_id: str, provider_session_id: str = "") -> dict[str, Any]:
        return {"closed": True}


class TavusAvatarProvider(BaseAvatarProvider):
    """Tavus Conversational Video Interface (CVI) WebRTC provider."""

    provider_name = "tavus"

    def __init__(self):
        self.settings = get_settings()

    def is_configured(self) -> bool:
        return bool(self.settings.tavus_api_key)

    async def create_session(
        self,
        *,
        profile: dict[str, Any],
        personality: dict[str, Any],
        system_prompt: str,
        session_id: str,
    ) -> dict[str, Any]:
        headers = {
            "Content-Type": "application/json",
            "x-api-key": self.settings.tavus_api_key,
        }
        pal_id = self.settings.tavus_pal_id
        face_id = self.settings.tavus_replica_id or self.settings.tavus_face_id or "r4b03c679d42"

        async with httpx.AsyncClient(timeout=20) as client:
            if not pal_id:
                pal_resp = await client.post(
                    "https://tavusapi.com/v2/pals",
                    headers=headers,
                    json={
                        "pal_name": f"PLACEMENT AI - {profile['name']}",
                        "system_prompt": system_prompt,
                        "pipeline_mode": "full",
                        "default_face_id": face_id,
                    },
                )
                if pal_resp.status_code >= 400:
                    raise AvatarProviderError(f"Tavus PAL creation failed ({pal_resp.status_code}): {pal_resp.text[:300]}")
                pal_id = pal_resp.json().get("pal_id", "")

            conv_resp = await client.post(
                "https://tavusapi.com/v2/conversations",
                headers=headers,
                json={
                    "pal_id": pal_id,
                    "replica_id": face_id,
                    "face_id": face_id,
                    "conversation_name": f"PlacementAI-{session_id[:8]}",
                    "properties": {"max_call_duration": 1800},
                },
            )
            if conv_resp.status_code >= 400:
                raise AvatarProviderError(f"Tavus conversation error ({conv_resp.status_code}): {conv_resp.text[:300]}")
            data = conv_resp.json()

        return {
            "mode": "webrtc_photorealistic",
            "provider": "tavus",
            "configured": True,
            "stream_id": data.get("conversation_id", ""),
            "conversation_url": data.get("conversation_url", ""),
            "transport": "daily_webrtc_iframe",
        }

    async def close_session(self, stream_id: str, provider_session_id: str = "") -> dict[str, Any]:
        if not stream_id or not self.is_configured():
            return {"closed": False}
        async with httpx.AsyncClient(timeout=10) as client:
            await client.post(
                f"https://tavusapi.com/v2/conversations/{stream_id}/end",
                headers={"x-api-key": self.settings.tavus_api_key},
            )
        return {"closed": True}


class HeyGenLiveAvatarProvider(BaseAvatarProvider):
    """HeyGen LiveAvatar WebRTC Session Token provider."""

    provider_name = "heygen"

    def __init__(self):
        self.settings = get_settings()

    def is_configured(self) -> bool:
        return bool(self.settings.heygen_api_key and self.settings.heygen_avatar_id)

    async def create_session(
        self,
        *,
        profile: dict[str, Any],
        personality: dict[str, Any],
        system_prompt: str,
        session_id: str,
    ) -> dict[str, Any]:
        headers = {
            "Content-Type": "application/json",
            "X-API-KEY": self.settings.heygen_api_key,
        }
        payload: dict[str, Any] = {
            "mode": "LITE",
            "avatar_id": self.settings.heygen_avatar_id,
        }
        if self.settings.heygen_voice_id:
            payload["avatar_persona"] = {
                "voice_id": self.settings.heygen_voice_id,
                "language": "en",
            }
        async with httpx.AsyncClient(timeout=20) as client:
            token_resp = await client.post(
                "https://api.liveavatar.com/v1/sessions/token",
                headers=headers,
                json=payload,
            )
            if token_resp.status_code >= 400:
                raise AvatarProviderError(
                    f"HeyGen LiveAvatar token error ({token_resp.status_code}): {token_resp.text[:300]}"
                )
            token_data = token_resp.json().get("data") or token_resp.json()
            session_token = token_data.get("session_token", "")
            stream_id = token_data.get("session_id", "")

            # Step 2: Start LiveKit room streaming session with obtained session token
            start_data: dict[str, Any] = {}
            if session_token:
                start_resp = await client.post(
                    "https://api.liveavatar.com/v1/sessions/start",
                    headers={
                        "Accept": "application/json",
                        "Authorization": f"Bearer {session_token}",
                    },
                )
                if start_resp.status_code >= 400:
                    raise AvatarProviderError(
                        f"HeyGen LiveAvatar start error ({start_resp.status_code}): {start_resp.text[:300]}"
                    )
                start_data = start_resp.json().get("data") or start_resp.json()

        return {
            "mode": "webrtc_photorealistic",
            "provider": "heygen",
            "configured": True,
            "stream_id": start_data.get("session_id", stream_id),
            "session_token": session_token,
            "livekit_url": start_data.get("livekit_url", ""),
            "livekit_client_token": start_data.get("livekit_client_token", ""),
            "ws_url": start_data.get("ws_url", ""),
            "transport": "heygen_liveavatar_livekit",
        }

    async def close_session(self, stream_id: str, provider_session_id: str = "") -> dict[str, Any]:
        if not stream_id or not self.is_configured():
            return {"closed": False}
        async with httpx.AsyncClient(timeout=10) as client:
            await client.post(
                "https://api.liveavatar.com/v1/sessions/stop",
                headers={
                    "Content-Type": "application/json",
                    "X-API-KEY": self.settings.heygen_api_key,
                },
                json={"session_id": stream_id},
            )
        return {"closed": True}


class DIDStreamsAvatarProvider(BaseAvatarProvider):
    """D-ID Agents Streams WebRTC provider (native browser RTCPeerConnection SDP)."""

    provider_name = "did"

    def __init__(self):
        self.settings = get_settings()

    def is_configured(self) -> bool:
        return bool(self.settings.did_api_key and self.settings.did_agent_id)

    def _auth_header(self) -> str:
        raw = self.settings.did_api_key.strip()
        if ":" in raw and not raw.startswith("Basic "):
            encoded = base64.b64encode(raw.encode("utf-8")).decode("ascii")
            return f"Basic {encoded}"
        return raw if raw.startswith("Basic ") else f"Basic {raw}"

    async def create_session(
        self,
        *,
        profile: dict[str, Any],
        personality: dict[str, Any],
        system_prompt: str,
        session_id: str,
    ) -> dict[str, Any]:
        url = f"https://api.d-id.com/agents/{self.settings.did_agent_id}/streams"
        headers = {
            "accept": "application/json",
            "content-type": "application/json",
            "authorization": self._auth_header(),
        }
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                url,
                headers=headers,
                json={"fluent": True, "stream_warmup": True, "compatibility_mode": "auto"},
            )
        if resp.status_code >= 400:
            raise AvatarProviderError(f"D-ID stream init failed ({resp.status_code}): {resp.text[:300]}")
        data = resp.json()
        return {
            "mode": "webrtc_photorealistic",
            "provider": "did",
            "configured": True,
            "stream_id": data.get("id", ""),
            "provider_session_id": data.get("session_id", ""),
            "offer": data.get("offer"),
            "ice_servers": data.get("ice_servers", []),
            "transport": "native_webrtc_sdp",
        }

    async def exchange_sdp(self, stream_id: str, answer_sdp: dict[str, Any], provider_session_id: str = "") -> dict[str, Any]:
        url = f"https://api.d-id.com/agents/{self.settings.did_agent_id}/streams/{stream_id}/sdp"
        headers = {
            "accept": "application/json",
            "content-type": "application/json",
            "authorization": self._auth_header(),
        }
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                url,
                headers=headers,
                json={"session_id": provider_session_id, "answer": answer_sdp},
            )
        if resp.status_code >= 400:
            raise AvatarProviderError(f"D-ID SDP answer failed ({resp.status_code}): {resp.text[:300]}")
        return resp.json()

    async def exchange_ice(
        self,
        stream_id: str,
        candidate: str,
        sdp_mid: str | None = None,
        sdp_m_line_index: int | None = None,
        provider_session_id: str = "",
    ) -> dict[str, Any]:
        url = f"https://api.d-id.com/agents/{self.settings.did_agent_id}/streams/{stream_id}/ice"
        headers = {
            "accept": "application/json",
            "content-type": "application/json",
            "authorization": self._auth_header(),
        }
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                url,
                headers=headers,
                json={
                    "session_id": provider_session_id,
                    "candidate": candidate,
                    "sdpMid": sdp_mid,
                    "sdpMLineIndex": sdp_m_line_index,
                },
            )
        if resp.status_code >= 400:
            raise AvatarProviderError(f"D-ID ICE candidate exchange failed ({resp.status_code}): {resp.text[:300]}")
        return resp.json() if resp.content else {"ok": True}

    async def speak(self, stream_id: str, text: str, provider_session_id: str = "") -> dict[str, Any]:
        url = f"https://api.d-id.com/agents/{self.settings.did_agent_id}/streams/{stream_id}"
        headers = {
            "accept": "application/json",
            "content-type": "application/json",
            "authorization": self._auth_header(),
        }
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                url,
                headers=headers,
                json={
                    "session_id": provider_session_id,
                    "script": {"type": "text", "input": text[:1200]},
                },
            )
        if resp.status_code >= 400:
            raise AvatarProviderError(f"D-ID speak failed ({resp.status_code}): {resp.text[:300]}")
        return resp.json()

    async def close_session(self, stream_id: str, provider_session_id: str = "") -> dict[str, Any]:
        if not stream_id or not self.is_configured():
            return {"closed": False}
        url = f"https://api.d-id.com/agents/{self.settings.did_agent_id}/streams/{stream_id}"
        async with httpx.AsyncClient(timeout=10) as client:
            await client.delete(
                url,
                headers={
                    "accept": "application/json",
                    "content-type": "application/json",
                    "authorization": self._auth_header(),
                },
                json={"session_id": provider_session_id} if provider_session_id else None,
            )
        return {"closed": True}


class Fallback3DHumanProvider(BaseAvatarProvider):
    """Articulated 3D corporate human interviewer fallback when external avatar credentials are unset."""

    provider_name = "fallback_3d_human"

    def is_configured(self) -> bool:
        return False

    async def create_session(
        self,
        *,
        profile: dict[str, Any],
        personality: dict[str, Any],
        system_prompt: str,
        session_id: str,
    ) -> dict[str, Any]:
        return {
            "mode": "fallback_3d_human",
            "provider": "fallback_3d_human",
            "configured": False,
            "demo_mode": True,
            "transport": "local_threejs_human_rig",
            "profile": profile,
            "personality": personality,
            "message": (
                "No external photorealistic avatar API key is configured (TAVUS_API_KEY, HEYGEN_API_KEY, or DID_API_KEY). "
                "Running articulated 3D human interviewer fallback with local Web Speech STT/TTS and lip-sync envelope."
            ),
        }


def resolve_avatar_provider() -> BaseAvatarProvider:
    settings = get_settings()
    choice = settings.avatar_provider
    providers: dict[str, BaseAvatarProvider] = {
        "tavus": TavusAvatarProvider(),
        "heygen": HeyGenLiveAvatarProvider(),
        "did": DIDStreamsAvatarProvider(),
    }
    if choice == "none":
        return Fallback3DHumanProvider()
    if choice in providers:
        prov = providers[choice]
        return prov if prov.is_configured() else Fallback3DHumanProvider()
    # auto: pick first configured photorealistic provider
    for key in ("tavus", "did", "heygen"):
        if providers[key].is_configured():
            return providers[key]
    return Fallback3DHumanProvider()


INTERVIEWER_PROFILES.append(
    {
        "id": "founder",
        "name": "Rohan Kapoor",
        "role": "Co-Founder & VP Engineering",
        "gender": "male",
        "default_personality": "technical",
        "description": "Coastal-office engineering founder evaluating product sense, ownership, and system rigor.",
        "voice_gender": "male",
        "avatar_theme": "navy-seaside",
        "accent_color": "#C8FF32",
    }
)

_PROFILE_ALIASES = {
    "hr-1": "male-hr",
    "hr-2": "female-hr",
    "tech-1": "male-tech",
    "tech-2": "female-tech",
}


def get_profile_by_id(profile_id: str) -> dict[str, Any]:
    normalized = _PROFILE_ALIASES.get(profile_id, profile_id)
    for p in INTERVIEWER_PROFILES:
        if p["id"] in (profile_id, normalized):
            return p
    return INTERVIEWER_PROFILES[0]


def get_personality_by_id(personality_id: str) -> dict[str, Any]:
    return INTERVIEWER_PERSONALITIES.get(personality_id, INTERVIEWER_PERSONALITIES["hr"])


# Clean interface & adapter aliases
AvatarProvider = BaseAvatarProvider
TavusProvider = TavusAvatarProvider
HeyGenProvider = HeyGenLiveAvatarProvider
DIDProvider = DIDStreamsAvatarProvider
DemoAvatarProvider = Fallback3DHumanProvider

AVATAR_PROVIDER_COMPARISON = [
    {
        "provider": "Tavus CVI (Selected Primary)",
        "full_duplex_voice": True,
        "lip_sync_expressions": "Phoenix real-time neural video + blinking + micro-expressions + gestures",
        "interruption_handling": "Native WebRTC turn-taking & barge-in",
        "sdk_transport": "Daily WebRTC room (`POST /v2/conversations`)",
        "credentials_required": "TAVUS_API_KEY (+ optional TAVUS_PAL_ID, TAVUS_FACE_ID)",
    },
    {
        "provider": "HeyGen LiveAvatar",
        "full_duplex_voice": True,
        "lip_sync_expressions": "FULL or LITE WebRTC streaming avatar with voice & lip-sync",
        "interruption_handling": "Supported via session control / LITE audio stream",
        "sdk_transport": "`POST /v1/sessions/token` + `@heygen/liveavatar-web-sdk`",
        "credentials_required": "HEYGEN_API_KEY, HEYGEN_AVATAR_ID",
    },
    {
        "provider": "D-ID Agents Streams",
        "full_duplex_voice": True,
        "lip_sync_expressions": "Fluent real-time talking portrait + warmup stream",
        "interruption_handling": "Supported via WebRTC / LiveKit agent session",
        "sdk_transport": "Native browser `RTCPeerConnection` SDP (`POST /agents/{id}/streams`)",
        "credentials_required": "DID_API_KEY, DID_AGENT_ID",
    },
    {
        "provider": "DemoAvatarProvider (Fallback)",
        "full_duplex_voice": True,
        "lip_sync_expressions": "Three.js articulated 3D corporate human (NOT photorealistic video)",
        "interruption_handling": "Local Web Audio VAD barge-in + Web Speech STT/TTS",
        "sdk_transport": "100% browser-local WebGL + Web Audio",
        "credentials_required": "None (automatically active when external keys are unset)",
    },
]
