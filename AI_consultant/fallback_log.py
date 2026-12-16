"""Throttled, payload-free diagnostics. Callers use fixed operation names."""
import logging
import threading
import time

_log = logging.getLogger("sino.fallback")
_lock = threading.Lock()
_last: dict[str, float] = {}


def warn_fallback(operation: str, error: Exception) -> None:
    now = time.monotonic()
    with _lock:
        if now - _last.get(operation, float("-inf")) < 60:
            return
        _last[operation] = now
    _log.warning("fallback operation=%s error=%s", operation, type(error).__name__)
