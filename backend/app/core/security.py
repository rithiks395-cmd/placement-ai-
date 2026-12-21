from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import base64
from typing import Any
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

try:
    import jwt as pyjwt
except ImportError:  # Fallback only if PyJWT is absent before pip install completes
    pyjwt = None

from app.core.config import get_settings

_password_hasher = PasswordHasher(time_cost=2, memory_cost=65536, parallelism=2)


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except VerifyMismatchError:
        return False
    except Exception:
        return False


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_access_token(
    subject: str,
    role: str,
    expires_delta: timedelta | None = None,
    extra_claims: dict[str, Any] | None = None,
) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expire = now + (
        expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    )
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    if extra_claims:
        payload.update(extra_claims)

    if pyjwt is not None:
        return pyjwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)

    header = {"alg": "HS256", "typ": "JWT"}
    h_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    sig = hmac.new(settings.secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_b64}.{p_b64}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    if pyjwt is not None:
        return pyjwt.decode(
            token, settings.secret_key, algorithms=[settings.jwt_algorithm]
        )

    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("Invalid token format")
    h_b64, p_b64, s_b64 = parts
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    expected_sig = hmac.new(
        settings.secret_key.encode("utf-8"), signing_input, hashlib.sha256
    ).digest()
    actual_sig = _b64url_decode(s_b64)
    if not hmac.compare_digest(expected_sig, actual_sig):
        raise ValueError("Invalid token signature")
    payload = json.loads(_b64url_decode(p_b64).decode("utf-8"))
    if payload.get("exp", 0) < int(datetime.now(timezone.utc).timestamp()):
        raise ValueError("Token expired")
    return payload


def create_action_token(
    purpose: str,
    subject: str,
    extra: dict[str, Any] | None = None,
    expires_minutes: int = 120,
) -> str:
    """Create a short-lived signed token for scoped QR mobile resume uploads & report links."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": subject,
        "role": f"action:{purpose}",
        "purpose": purpose,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=expires_minutes)).timestamp()),
        **(extra or {}),
    }
    if pyjwt is not None:
        return pyjwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)
    header = {"alg": "HS256", "typ": "JWT"}
    h_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    sig = hmac.new(settings.secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_b64}.{p_b64}.{_b64url_encode(sig)}"


def decode_action_token(token: str, expected_purpose: str) -> dict[str, Any]:
    """Decode and validate a signed mobile action token for its exact purpose."""
    payload = decode_access_token(token)
    if payload.get("purpose") != expected_purpose:
        raise ValueError("Token purpose mismatch")
    return payload
