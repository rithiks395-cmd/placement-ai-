import os
from functools import lru_cache
from pathlib import Path
from dotenv import load_dotenv
from pydantic import BaseModel, Field

ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]

# Load backend/.env first if present, then root .env
load_dotenv(BACKEND_DIR / ".env")
load_dotenv(ROOT_DIR / ".env")


class Settings(BaseModel):
    app_name: str = os.getenv("APP_NAME", "PLACEMENT AI")
    environment: str = os.getenv("ENVIRONMENT", "development")
    debug: bool = os.getenv("DEBUG", "true").lower() == "true"
    secret_key: str = os.getenv(
        "SECRET_KEY",
        "dev-only-change-this-secret-key-before-production-deployment-64chars",
    )
    jwt_algorithm: str = os.getenv("JWT_ALGORITHM", "HS256")
    access_token_expire_minutes: int = int(
        os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440")
    )
    frontend_origin: str = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")

    database_url: str = os.getenv(
        "DATABASE_URL",
        f"sqlite:///{(BACKEND_DIR / 'placement_ai.db').as_posix()}",
    )

    llm_provider: str = os.getenv("LLM_PROVIDER", "gemini").lower()
    llm_model: str = os.getenv("LLM_MODEL", "gemini-2.5-flash")
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    llm_api_key: str = os.getenv("LLM_API_KEY", "")
    llm_base_url: str = os.getenv("LLM_BASE_URL", "")
    llm_timeout_seconds: int = int(os.getenv("LLM_TIMEOUT_SECONDS", "45"))

    code_sandbox_provider: str = os.getenv("CODE_SANDBOX_PROVIDER", "piston").lower()
    piston_api_url: str = os.getenv(
        "PISTON_API_URL", "https://emkc.org/api/v2/piston/execute"
    )
    judge0_api_url: str = os.getenv("JUDGE0_API_URL", "")
    judge0_api_key: str = os.getenv("JUDGE0_API_KEY", "")

    # Real-Time Photorealistic Avatar Provider (tavus | heygen | did | auto | none)
    avatar_provider: str = Field(default_factory=lambda: os.getenv("AVATAR_PROVIDER", "auto").lower())
    tavus_api_key: str = Field(default_factory=lambda: os.getenv("TAVUS_API_KEY", ""))
    tavus_pal_id: str = Field(default_factory=lambda: os.getenv("TAVUS_PAL_ID", ""))
    tavus_replica_id: str = Field(default_factory=lambda: os.getenv("TAVUS_REPLICA_ID", ""))
    tavus_face_id: str = Field(default_factory=lambda: os.getenv("TAVUS_FACE_ID", ""))
    heygen_api_key: str = Field(default_factory=lambda: os.getenv("HEYGEN_API_KEY", ""))
    heygen_avatar_id: str = Field(default_factory=lambda: os.getenv("HEYGEN_AVATAR_ID", ""))
    heygen_voice_id: str = Field(default_factory=lambda: os.getenv("HEYGEN_VOICE_ID", ""))
    did_api_key: str = Field(default_factory=lambda: os.getenv("DID_API_KEY", ""))
    did_agent_id: str = Field(default_factory=lambda: os.getenv("DID_AGENT_ID", ""))
    elevenlabs_api_key: str = Field(default_factory=lambda: os.getenv("ELEVENLABS_API_KEY", ""))
    elevenlabs_voice_id_female: str = Field(default_factory=lambda: os.getenv("ELEVENLABS_VOICE_ID_FEMALE", "21m00Tcm4TlvDq8ikWAM"))
    elevenlabs_voice_id_male: str = Field(default_factory=lambda: os.getenv("ELEVENLABS_VOICE_ID_MALE", "TxGEqnHWrfWFTfGW9XjX"))

    # Optional SMTP automatic report email delivery
    smtp_host: str = Field(default_factory=lambda: os.getenv("SMTP_HOST", ""))
    smtp_port: int = Field(default_factory=lambda: int(os.getenv("SMTP_PORT", "587")))
    smtp_user: str = Field(default_factory=lambda: os.getenv("SMTP_USER", ""))
    smtp_password: str = Field(default_factory=lambda: os.getenv("SMTP_PASSWORD", ""))
    smtp_from: str = Field(default_factory=lambda: os.getenv("SMTP_FROM", ""))
    smtp_use_tls: bool = Field(
        default_factory=lambda: os.getenv("SMTP_USE_TLS", "true").lower() not in {"0", "false", "no"}
    )
    smtp_default_to: str = Field(default_factory=lambda: os.getenv("SMTP_DEFAULT_TO", ""))

    max_resume_size_mb: int = int(os.getenv("MAX_RESUME_SIZE_MB", "5"))
    upload_dir: str = os.getenv(
        "UPLOAD_DIR", (BACKEND_DIR / "uploads").as_posix()
    )

    rate_limit_default: str = os.getenv("RATE_LIMIT_DEFAULT", "120/minute")
    rate_limit_ai: str = os.getenv("RATE_LIMIT_AI", "30/minute")

    def resolve_llm_key(self, override_key: str | None = None, override_provider: str | None = None) -> tuple[str, str]:
        provider = (override_provider or self.llm_provider).lower()
        if override_key and override_key.strip():
            key = override_key.strip()
            if key.startswith(("AQ.", "AIza")) and provider in {"", "openai", "openai_compatible", "gemini"}:
                return "gemini", key
            return provider, key
        if provider == "gemini":
            return provider, (self.gemini_api_key or self.llm_api_key).strip()
        if provider == "openai":
            return provider, (self.openai_api_key or self.llm_api_key).strip()
        return provider, (self.llm_api_key or self.openai_api_key or self.gemini_api_key).strip()


@lru_cache()
def get_settings() -> Settings:
    return Settings()


def get_local_lan_ip() -> str:
    """Return this machine's local Wi-Fi/LAN IPv4 address for same-network phone QR access."""
    import socket

    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("10.255.255.255", 1))
        ip = sock.getsockname()[0]
        if ip and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    finally:
        sock.close()
    return ""
