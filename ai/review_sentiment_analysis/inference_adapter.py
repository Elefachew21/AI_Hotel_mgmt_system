"""Isolated CPU inference adapter for the verified encrypted sentiment model."""

from __future__ import annotations

import hashlib
import io
import os
import pickle
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import torch
from cryptography.fernet import Fernet, InvalidToken

from key_provider import KeyProviderError, load_fernet_key
from model import SentimentLSTM
from preprocess import clean_text, encode_and_pad


MODEL_VERSION = "friend-bilstm-v1"
MAX_REVIEW_LENGTH = 5_000
EXPECTED_MODEL_SHA256 = "6912DDE190F8E940DEAE39777D2293840290BB1F5F0F20A581840F643D0C5963"
EXPECTED_VOCABULARY_SHA256 = "60AA4C3C7EE2F11106BCA2AAEAD72D5533B57C63A335E61909836A4EF5F183BF"


class InferenceAdapterError(RuntimeError):
    """Raised for safe, operationally actionable artifact/inference failures."""


class InputValidationError(ValueError):
    """Raised when review input does not meet the adapter contract."""


class _RestrictedUnpickler(pickle.Unpickler):
    def find_class(self, module_name, name):
        raise pickle.UnpicklingError("Global pickle lookups are not allowed.")


@dataclass(frozen=True)
class SentimentResult:
    sentiment: str
    positive_probability: float
    negative_probability: float
    confidence: float
    model_version: str = MODEL_VERSION

    def as_dict(self):
        return {
            "sentiment": self.sentiment,
            "positive_probability": self.positive_probability,
            "negative_probability": self.negative_probability,
            "confidence": self.confidence,
            "model_version": self.model_version,
        }


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest().upper()


def _default_protected_key_path() -> Path:
    local_app_data = os.environ.get("LOCALAPPDATA")
    if not local_app_data:
        raise InferenceAdapterError("LOCALAPPDATA is not configured.")
    return Path(local_app_data) / "GethevaReviewSentiment" / "fernet.key.dpapi"


def _load_vocabulary(vocabulary_bytes: bytes) -> dict[str, int]:
    try:
        vocabulary = _RestrictedUnpickler(io.BytesIO(vocabulary_bytes)).load()
    except Exception as exc:
        raise InferenceAdapterError("The vocabulary could not be safely loaded.") from exc
    if not isinstance(vocabulary, dict) or not all(
        isinstance(key, str) and isinstance(value, int) and not isinstance(value, bool) and value >= 0
        for key, value in vocabulary.items()
    ):
        raise InferenceAdapterError("The vocabulary must be a dictionary of string tokens and integer IDs.")
    return vocabulary


class SentimentInferenceAdapter:
    def __init__(
        self,
        artifact_dir: Path | str | None = None,
        protected_key_path: Path | str | None = None,
        key_unprotector: Callable[[bytes], bytes] | None = None,
        key_provider: Callable[[], bytes] | None = None,
    ):
        self.artifact_dir = Path(artifact_dir) if artifact_dir else Path(__file__).resolve().parent / "artifacts"
        self.encrypted_model_path = self.artifact_dir / "model_encrypted.fernet"
        self.vocabulary_path = self.artifact_dir / "word_to_int.pkl"
        self.protected_key_path = Path(protected_key_path) if protected_key_path else None
        self._key_unprotector = key_unprotector
        self._key_provider = key_provider
        self.vocabulary = self._load_artifacts()

    def _load_artifacts(self):
        if not self.encrypted_model_path.is_file():
            raise InferenceAdapterError("The encrypted model artifact is missing.")
        if not self.vocabulary_path.is_file():
            raise InferenceAdapterError("The vocabulary artifact is missing.")
        try:
            encrypted_model = self.encrypted_model_path.read_bytes()
            vocabulary_bytes = self.vocabulary_path.read_bytes()
        except OSError as exc:
            raise InferenceAdapterError("A sentiment artifact could not be read.") from exc

        if _sha256(vocabulary_bytes) != EXPECTED_VOCABULARY_SHA256:
            raise InferenceAdapterError("The vocabulary integrity check failed.")
        vocabulary = _load_vocabulary(vocabulary_bytes)

        try:
            if self._key_provider:
                plaintext_key = self._key_provider()
            elif self._key_unprotector:
                protected_key_path = self.protected_key_path or _default_protected_key_path()
                plaintext_key = self._key_unprotector(protected_key_path.read_bytes())
            else:
                plaintext_key = load_fernet_key(protected_key_path=self.protected_key_path)
        except (KeyProviderError, OSError) as exc:
            raise InferenceAdapterError(str(exc)) from exc
        try:
            plaintext_model = Fernet(plaintext_key).decrypt(encrypted_model)
        except (InvalidToken, TypeError, ValueError) as exc:
            raise InferenceAdapterError("The encrypted model could not be decrypted.") from exc
        finally:
            del plaintext_key

        try:
            if _sha256(plaintext_model) != EXPECTED_MODEL_SHA256:
                raise InferenceAdapterError("The decrypted model integrity check failed.")
            state_dict = torch.load(io.BytesIO(plaintext_model), map_location="cpu", weights_only=True)
        except InferenceAdapterError:
            raise
        except Exception as exc:
            raise InferenceAdapterError("The decrypted model state could not be safely loaded.") from exc
        finally:
            del plaintext_model

        if not isinstance(state_dict, Mapping):
            raise InferenceAdapterError("The model artifact did not contain a state dictionary.")
        try:
            model = SentimentLSTM(len(vocabulary) + 1)
            model.load_state_dict(state_dict, strict=True)
        except Exception as exc:
            raise InferenceAdapterError("The model state dictionary does not match the verified architecture.") from exc
        model.to("cpu")
        model.eval()
        self.model = model
        return vocabulary

    def predict(self, review_text: str) -> SentimentResult:
        if not isinstance(review_text, str):
            raise InputValidationError("Review text must be a string.")
        if not review_text.strip():
            raise InputValidationError("Review text must not be empty.")
        if len(review_text) > MAX_REVIEW_LENGTH:
            raise InputValidationError(f"Review text must be at most {MAX_REVIEW_LENGTH} characters.")

        cleaned = clean_text(review_text)
        if not cleaned:
            raise InputValidationError("Review text contains no supported English letters.")
        encoded = encode_and_pad(cleaned, self.vocabulary)
        tensor_input = torch.from_numpy(encoded).unsqueeze(0).long().to("cpu")

        with torch.no_grad():
            positive_probability = float(self.model(tensor_input).item())
        negative_probability = 1.0 - positive_probability
        sentiment = "Positive" if positive_probability > 0.5 else "Negative"
        confidence = positive_probability if sentiment == "Positive" else negative_probability
        return SentimentResult(
            sentiment=sentiment,
            positive_probability=positive_probability,
            negative_probability=negative_probability,
            confidence=confidence,
        )
