"""Explicit Fernet key providers for local and Linux deployments."""

from __future__ import annotations

import os
import sys
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

from dpapi_provider import DpapiError, unprotect_current_user


class KeyProviderError(RuntimeError):
    """Raised when the configured sentiment key provider is unavailable."""


def _validate_fernet_key(value: bytes) -> bytes:
    try:
        Fernet(value)
    except (TypeError, ValueError, InvalidToken) as exc:
        raise KeyProviderError("The configured sentiment Fernet key is invalid.") from exc
    return value


def _default_dpapi_path() -> Path:
    local_app_data = os.environ.get("LOCALAPPDATA")
    if not local_app_data:
        raise KeyProviderError("LOCALAPPDATA is not configured for the DPAPI provider.")
    return Path(local_app_data) / "GethevaReviewSentiment" / "fernet.key.dpapi"


def load_fernet_key(*, provider: str | None = None, protected_key_path: Path | str | None = None) -> bytes:
    configured = provider if provider is not None else os.environ.get("SENTIMENT_KEY_PROVIDER")
    selected = str(configured or "").strip().lower()
    if not selected:
        if sys.platform == "win32":
            selected = "dpapi"
        else:
            raise KeyProviderError("SENTIMENT_KEY_PROVIDER must be explicitly configured on non-Windows systems.")

    if selected == "environment":
        value = os.environ.get("SENTIMENT_FERNET_KEY")
        if not value:
            raise KeyProviderError("SENTIMENT_FERNET_KEY is not configured.")
        try:
            return _validate_fernet_key(value.encode("ascii"))
        except UnicodeEncodeError as exc:
            raise KeyProviderError("The configured sentiment Fernet key is invalid.") from exc

    if selected == "dpapi":
        if sys.platform != "win32":
            raise KeyProviderError("The DPAPI provider is available only on Windows.")
        path = Path(protected_key_path) if protected_key_path else _default_dpapi_path()
        if not path.is_file():
            raise KeyProviderError("The protected DPAPI key artifact is missing.")
        try:
            protected_blob = path.read_bytes()
            key = unprotect_current_user(protected_blob)
        except (OSError, DpapiError) as exc:
            raise KeyProviderError("The protected DPAPI key could not be unprotected.") from exc
        return _validate_fernet_key(key)

    raise KeyProviderError("SENTIMENT_KEY_PROVIDER is unsupported.")
