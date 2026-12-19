"""Private HTTP wrapper for the isolated sentiment inference adapter."""

from __future__ import annotations

import hmac
import os
import threading
from typing import Callable

from flask import Flask, jsonify, request

from inference_adapter import (
    MAX_REVIEW_LENGTH,
    InferenceAdapterError,
    InputValidationError,
    SentimentInferenceAdapter,
)


def _error(message: str, code: str, status: int):
    return jsonify({"error": code, "message": message}), status


def create_app(adapter_factory: Callable[[], SentimentInferenceAdapter] | None = None) -> Flask:
    app = Flask(__name__)
    adapter_loader = adapter_factory or SentimentInferenceAdapter
    adapter = None
    adapter_lock = threading.Lock()

    def get_adapter():
        nonlocal adapter
        if adapter is None:
            with adapter_lock:
                if adapter is None:
                    adapter = adapter_loader()
        return adapter

    def authorized():
        expected = os.environ.get("SENTIMENT_API_TOKEN")
        header = request.headers.get("Authorization", "")

        authorization_header_present = bool(header)
        bearer_prefix_present = header.startswith("Bearer ")
        supplied = header[7:].strip() if bearer_prefix_present else ""

        tokens_match = (
            bool(expected)
            and bool(supplied)
            and hmac.compare_digest(supplied, expected)
        )

        app.logger.info(
            "Sentiment authorization diagnostics: "
            "token_configured=%s "
            "authorization_header_present=%s "
            "bearer_prefix_present=%s "
            "expected_token_length=%d "
            "supplied_token_length=%d "
            "tokens_match=%s",
            bool(expected),
            authorization_header_present,
            bearer_prefix_present,
            len(expected or ""),
            len(supplied),
            tokens_match,
        )

        return bool(expected) and bearer_prefix_present and tokens_match

    @app.get("/health")
    def health():
        return jsonify({"status": "ok"})

    @app.post("/predict")
    def predict():
        if not os.environ.get("SENTIMENT_API_TOKEN"):
            return _error("Sentiment service authorization is not configured.", "SERVICE_MISCONFIGURED", 503)
        if not authorized():
            return _error("Authorization is required.", "UNAUTHORIZED", 401)
        if not request.is_json:
            return _error("A JSON request body is required.", "INVALID_CONTENT_TYPE", 415)

        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            return _error("A JSON object is required.", "INVALID_JSON", 400)
        if "review" not in payload:
            return _error("The review field is required.", "INVALID_REVIEW", 400)
        if not isinstance(payload["review"], str):
            return _error("The review field must be a string.", "INVALID_REVIEW", 400)
        if len(payload["review"]) > MAX_REVIEW_LENGTH:
            return _error("The review exceeds the maximum allowed length.", "INVALID_REVIEW", 400)

        try:
            result = get_adapter().predict(payload["review"])
            return jsonify({"status": "COMPLETED", **result.as_dict()})
        except InputValidationError as error:
            return _error(str(error), "INVALID_REVIEW", 400)
        except InferenceAdapterError:
            return _error("Sentiment model is temporarily unavailable.", "MODEL_UNAVAILABLE", 503)
        except Exception:
            return _error("Sentiment analysis could not be completed.", "INFERENCE_FAILED", 500)

    return app


app = create_app()


if __name__ == "__main__":
    app.run(
        host=os.environ.get("SENTIMENT_BIND_HOST", "127.0.0.1"),
        port=int(os.environ.get("SENTIMENT_PORT", "5050")),
        debug=False,
    )
