"""Windows DPAPI CurrentUser key unprotection.

This module deliberately contains no model or application logic so a future
secret provider can replace it without changing inference behavior.
"""

from __future__ import annotations

import ctypes
import ctypes.wintypes as wintypes
import sys


class DpapiError(RuntimeError):
    """Raised when Windows DPAPI cannot unprotect a protected blob."""


class _DataBlob(ctypes.Structure):
    _fields_ = [
        ("cbData", wintypes.DWORD),
        ("pbData", ctypes.POINTER(ctypes.c_ubyte)),
    ]


def _load_windows_api():
    if sys.platform != "win32":
        raise DpapiError("Windows DPAPI is only available on Windows.")

    crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    crypt32.CryptUnprotectData.argtypes = [
        ctypes.POINTER(_DataBlob),
        ctypes.POINTER(wintypes.LPWSTR),
        ctypes.POINTER(_DataBlob),
        wintypes.LPVOID,
        wintypes.LPVOID,
        wintypes.DWORD,
        ctypes.POINTER(_DataBlob),
    ]
    crypt32.CryptUnprotectData.restype = wintypes.BOOL
    kernel32.LocalFree.argtypes = [wintypes.HLOCAL]
    kernel32.LocalFree.restype = wintypes.HLOCAL
    return crypt32, kernel32


def unprotect_current_user(protected_blob: bytes) -> bytes:
    """Unprotect a DPAPI CurrentUser blob and release Windows buffers."""

    if not isinstance(protected_blob, bytes) or not protected_blob:
        raise DpapiError("The DPAPI key blob is empty or invalid.")

    crypt32, kernel32 = _load_windows_api()
    source_buffer = (ctypes.c_ubyte * len(protected_blob)).from_buffer_copy(protected_blob)
    source = _DataBlob(
        len(protected_blob),
        ctypes.cast(source_buffer, ctypes.POINTER(ctypes.c_ubyte)),
    )
    output = _DataBlob()
    description = wintypes.LPWSTR()

    if not crypt32.CryptUnprotectData(
        ctypes.byref(source),
        ctypes.byref(description),
        None,
        None,
        None,
        0,
        ctypes.byref(output),
    ):
        raise DpapiError("Windows DPAPI could not unprotect the key blob.")

    try:
        return ctypes.string_at(output.pbData, output.cbData)
    finally:
        if description:
            kernel32.LocalFree(description)
        if output.pbData:
            kernel32.LocalFree(output.pbData)
