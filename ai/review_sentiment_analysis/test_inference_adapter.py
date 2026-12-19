import os
import tempfile
import unittest
from pathlib import Path

from cryptography.fernet import Fernet

from dpapi_provider import unprotect_current_user
from inference_adapter import (
    MAX_REVIEW_LENGTH,
    InputValidationError,
    InferenceAdapterError,
    SentimentInferenceAdapter,
)


BASE_DIR = Path(__file__).resolve().parent
ARTIFACT_DIR = BASE_DIR / "artifacts"
KEY_PATH = Path(os.environ["LOCALAPPDATA"]) / "GethevaReviewSentiment" / "fernet.key.dpapi"


class SentimentInferenceAdapterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.adapter = SentimentInferenceAdapter()

    def test_dpapi_model_and_vocabulary_load(self):
        self.assertEqual(len(self.adapter.vocabulary), 13933)
        self.assertFalse(self.adapter.model.training)

    def test_positive_example(self):
        result = self.adapter.predict("The room was spotless and the staff were wonderful.")
        self.assertEqual(result.sentiment, "Positive")
        self.assertGreater(result.positive_probability, 0.5)

    def test_negative_example(self):
        result = self.adapter.predict("The room was dirty and the staff were rude.")
        self.assertEqual(result.sentiment, "Negative")
        self.assertGreater(result.negative_probability, 0.5)

    def test_probabilities_and_confidence(self):
        result = self.adapter.predict("The hotel was fine.")
        self.assertGreaterEqual(result.positive_probability, 0.0)
        self.assertLessEqual(result.positive_probability, 1.0)
        self.assertGreaterEqual(result.negative_probability, 0.0)
        self.assertLessEqual(result.negative_probability, 1.0)
        self.assertAlmostEqual(result.positive_probability + result.negative_probability, 1.0, places=6)
        selected = result.positive_probability if result.sentiment == "Positive" else result.negative_probability
        self.assertAlmostEqual(result.confidence, selected, places=7)

    def test_repeated_input_is_identical(self):
        text = "The room was clean but the food was terrible."
        self.assertEqual(self.adapter.predict(text), self.adapter.predict(text))

    def test_empty_input_rejected(self):
        with self.assertRaises(InputValidationError):
            self.adapter.predict("   ")

    def test_non_string_input_rejected(self):
        with self.assertRaises(InputValidationError):
            self.adapter.predict(None)

    def test_excessively_long_input_rejected(self):
        with self.assertRaises(InputValidationError):
            self.adapter.predict("a" * (MAX_REVIEW_LENGTH + 1))

    def test_missing_model_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(InferenceAdapterError, "encrypted model"):
                SentimentInferenceAdapter(artifact_dir=directory, protected_key_path=KEY_PATH)

    def test_missing_vocabulary_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            model_path = Path(directory) / "model_encrypted.fernet"
            model_path.write_bytes((ARTIFACT_DIR / "model_encrypted.fernet").read_bytes())
            with self.assertRaisesRegex(InferenceAdapterError, "vocabulary"):
                SentimentInferenceAdapter(artifact_dir=directory, protected_key_path=KEY_PATH)

    def test_missing_dpapi_key_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory) / "model_encrypted.fernet").write_bytes((ARTIFACT_DIR / "model_encrypted.fernet").read_bytes())
            (Path(directory) / "word_to_int.pkl").write_bytes((ARTIFACT_DIR / "word_to_int.pkl").read_bytes())
            with self.assertRaisesRegex(InferenceAdapterError, "DPAPI key"):
                SentimentInferenceAdapter(artifact_dir=directory, protected_key_path=Path(directory) / "missing.dpapi")

    def test_incorrect_key_rejected(self):
        with self.assertRaisesRegex(InferenceAdapterError, "decrypted"):
            SentimentInferenceAdapter(key_unprotector=lambda _: Fernet.generate_key())

    def test_corrupted_encrypted_artifact_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            directory = Path(directory)
            protected_key = KEY_PATH.read_bytes()
            valid_key = unprotect_current_user(protected_key)
            encrypted = Fernet(valid_key).encrypt(b"not-a-model")
            (directory / "model_encrypted.fernet").write_bytes(encrypted)
            (directory / "word_to_int.pkl").write_bytes((ARTIFACT_DIR / "word_to_int.pkl").read_bytes())
            with self.assertRaisesRegex(InferenceAdapterError, "integrity"):
                SentimentInferenceAdapter(
                    artifact_dir=directory,
                    protected_key_path=KEY_PATH,
                    key_unprotector=lambda _: valid_key,
                )


if __name__ == "__main__":
    unittest.main()
