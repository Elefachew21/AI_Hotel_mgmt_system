import os
import unittest
from unittest.mock import Mock

from app import create_app
from inference_adapter import InferenceAdapterError, InputValidationError, SentimentResult


TOKEN = "test-only-sentiment-token"


class SentimentApiTests(unittest.TestCase):
    def setUp(self):
        self.previous_token = os.environ.get("SENTIMENT_API_TOKEN")
        os.environ["SENTIMENT_API_TOKEN"] = TOKEN
        self.adapter = Mock()
        self.adapter.predict.return_value = SentimentResult(
            sentiment="Positive",
            positive_probability=0.9,
            negative_probability=0.1,
            confidence=0.9,
        )
        self.client = create_app(lambda: self.adapter).test_client()

    def tearDown(self):
        if self.previous_token is None:
            os.environ.pop("SENTIMENT_API_TOKEN", None)
        else:
            os.environ["SENTIMENT_API_TOKEN"] = self.previous_token

    def test_health_does_not_require_model_or_token(self):
        os.environ.pop("SENTIMENT_API_TOKEN", None)
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, {"status": "ok"})

    def test_predict_requires_bearer_token(self):
        response = self.client.post("/predict", json={"review": "The room was clean."})
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json["error"], "UNAUTHORIZED")

    def test_predict_rejects_wrong_token(self):
        response = self.client.post("/predict", headers={"Authorization": "Bearer wrong"}, json={"review": "The room was clean."})
        self.assertEqual(response.status_code, 401)

    def test_predict_rejects_invalid_json_and_content_type(self):
        content_type = self.client.post("/predict", headers={"Authorization": f"Bearer {TOKEN}"}, data="review")
        self.assertEqual(content_type.status_code, 415)
        invalid = self.client.post("/predict", headers={"Authorization": f"Bearer {TOKEN}"}, json=["review"])
        self.assertEqual(invalid.status_code, 400)

    def test_predict_rejects_missing_or_invalid_review(self):
        headers = {"Authorization": f"Bearer {TOKEN}"}
        missing = self.client.post("/predict", headers=headers, json={})
        self.assertEqual(missing.status_code, 400)
        invalid = self.client.post("/predict", headers=headers, json={"review": 5})
        self.assertEqual(invalid.status_code, 400)
        too_long = self.client.post("/predict", headers=headers, json={"review": "a" * 5001})
        self.assertEqual(too_long.status_code, 400)

    def test_predict_returns_validated_result(self):
        response = self.client.post("/predict", headers={"Authorization": f"Bearer {TOKEN}"}, json={"review": "The room was clean."})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["status"], "COMPLETED")
        self.assertEqual(response.json["sentiment"], "Positive")
        self.adapter.predict.assert_called_once_with("The room was clean.")

    def test_model_unavailable_returns_safe_error(self):
        self.adapter.predict.side_effect = InferenceAdapterError("private path must not leak")
        response = self.client.post("/predict", headers={"Authorization": f"Bearer {TOKEN}"}, json={"review": "The room was clean."})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json["error"], "MODEL_UNAVAILABLE")
        self.assertNotIn("private path", response.get_data(as_text=True))

    def test_input_and_unexpected_failures_are_safe(self):
        self.adapter.predict.side_effect = InputValidationError("safe validation message")
        response = self.client.post("/predict", headers={"Authorization": f"Bearer {TOKEN}"}, json={"review": "The room was clean."})
        self.assertEqual(response.status_code, 400)
        self.assertIn("safe validation message", response.get_data(as_text=True))

        self.adapter.predict.side_effect = RuntimeError("secret stack detail")
        response = self.client.post("/predict", headers={"Authorization": f"Bearer {TOKEN}"}, json={"review": "The room was clean."})
        self.assertEqual(response.status_code, 500)
        self.assertNotIn("secret stack detail", response.get_data(as_text=True))

    def test_missing_server_token_is_configuration_error(self):
        os.environ.pop("SENTIMENT_API_TOKEN", None)
        response = self.client.post("/predict", json={"review": "The room was clean."})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json["error"], "SERVICE_MISCONFIGURED")


if __name__ == "__main__":
    unittest.main()
