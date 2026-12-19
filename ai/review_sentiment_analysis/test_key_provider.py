import os
import sys
import unittest
from unittest.mock import patch

from cryptography.fernet import Fernet

from key_provider import KeyProviderError, load_fernet_key


class KeyProviderTests(unittest.TestCase):
    def setUp(self):
        self.previous_provider = os.environ.get("SENTIMENT_KEY_PROVIDER")
        self.previous_key = os.environ.get("SENTIMENT_FERNET_KEY")
        os.environ.pop("SENTIMENT_KEY_PROVIDER", None)
        os.environ.pop("SENTIMENT_FERNET_KEY", None)

    def tearDown(self):
        for name, value in (("SENTIMENT_KEY_PROVIDER", self.previous_provider), ("SENTIMENT_FERNET_KEY", self.previous_key)):
            if value is None:
                os.environ.pop(name, None)
            else:
                os.environ[name] = value

    def test_environment_provider_loads_valid_key(self):
        key = Fernet.generate_key()
        os.environ["SENTIMENT_KEY_PROVIDER"] = "environment"
        os.environ["SENTIMENT_FERNET_KEY"] = key.decode("ascii")
        self.assertEqual(load_fernet_key(), key)

    def test_environment_provider_rejects_missing_key(self):
        os.environ["SENTIMENT_KEY_PROVIDER"] = "environment"
        with self.assertRaisesRegex(KeyProviderError, "SENTIMENT_FERNET_KEY"):
            load_fernet_key()

    def test_environment_provider_rejects_invalid_key_without_exposing_value(self):
        os.environ["SENTIMENT_KEY_PROVIDER"] = "environment"
        os.environ["SENTIMENT_FERNET_KEY"] = "not-a-real-key"
        with self.assertRaises(KeyProviderError) as context:
            load_fernet_key()
        self.assertNotIn("not-a-real-key", str(context.exception))

    def test_unsupported_provider_is_rejected(self):
        with self.assertRaisesRegex(KeyProviderError, "unsupported"):
            load_fernet_key(provider="unknown")

    def test_linux_does_not_fall_back_to_dpapi(self):
        with patch.object(sys, "platform", "linux"):
            with self.assertRaisesRegex(KeyProviderError, "explicitly configured"):
                load_fernet_key()

    def test_linux_explicit_dpapi_is_rejected(self):
        with patch.object(sys, "platform", "linux"):
            with self.assertRaisesRegex(KeyProviderError, "Windows"):
                load_fernet_key(provider="dpapi")

    def test_windows_defaults_to_existing_dpapi_provider(self):
        expected = Fernet.generate_key()
        with patch.object(sys, "platform", "win32"), patch("key_provider.unprotect_current_user", return_value=expected):
            with patch("pathlib.Path.is_file", return_value=True), patch("pathlib.Path.read_bytes", return_value=b"protected"):
                self.assertEqual(load_fernet_key(), expected)


if __name__ == "__main__":
    unittest.main()
