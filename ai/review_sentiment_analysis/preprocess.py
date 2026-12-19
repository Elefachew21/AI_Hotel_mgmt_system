"""The verified friend-project preprocessing, unchanged."""

import re

import numpy as np


def clean_text(text):
    if not isinstance(text, str):
        return ""
    text = text.lower()
    text = re.sub(r"[^a-z\s]", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def encode_and_pad(text, word_to_int, max_len=50):
    tokens = [word_to_int.get(word, 0) for word in text.split()]
    result = np.zeros(max_len, dtype=int)
    if len(tokens) > 0:
        actual = tokens[-max_len:]
        result[-len(actual):] = actual
    return result
