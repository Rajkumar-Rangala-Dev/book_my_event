"""Client IP detection, DRF throttles and small cache-backed rate-limit helpers.

Everything here works for any client (website, Android, iOS): limits are keyed on the client IP or on
a value from the request body (phone, username), never on cookies or browser-only headers.
"""
import hashlib
import math
import time

from django.conf import settings
from django.core.cache import cache
from rest_framework.settings import api_settings
from rest_framework.throttling import AnonRateThrottle, ScopedRateThrottle, UserRateThrottle


def client_ip(request) -> str:
    """The real client address.

    1. The header set by our edge proxy (Fly.io's `Fly-Client-IP`, see CLIENT_IP_HEADER). Fly overwrites it,
       so clients cannot spoof it.
    2. Otherwise X-Forwarded-For with REST_FRAMEWORK NUM_PROXIES semantics: the hop added by our own proxy
       (rightmost for NUM_PROXIES=1). Hops further left are client-supplied and ignored.
    3. Otherwise REMOTE_ADDR.
    """
    meta = getattr(request, "META", {})
    header = getattr(settings, "CLIENT_IP_HEADER", "")
    if header:
        value = meta.get(header, "").strip()
        if value:
            return value
    num_proxies = api_settings.NUM_PROXIES
    xff = meta.get("HTTP_X_FORWARDED_FOR", "")
    if xff and num_proxies:
        hops = [h.strip() for h in xff.split(",") if h.strip()]
        if hops:
            return hops[-min(num_proxies, len(hops))]
    return meta.get("REMOTE_ADDR", "") or "unknown"


class _ClientIPMixin:
    def get_ident(self, request):
        return client_ip(request)


class ClientIPAnonRateThrottle(_ClientIPMixin, AnonRateThrottle):
    pass


class ClientIPUserRateThrottle(_ClientIPMixin, UserRateThrottle):
    pass


class ClientIPScopedRateThrottle(_ClientIPMixin, ScopedRateThrottle):
    pass


def hashed(value: str) -> str:
    """Cache-key-safe digest, so raw phone numbers and usernames are not stored as cache keys."""
    return hashlib.sha256(f"{settings.SECRET_KEY}:{value}".encode()).hexdigest()[:32]


def seconds_until(until: float | None, now: float | None = None) -> int:
    if not until:
        return 0
    left = until - (now if now is not None else time.time())
    return max(0, math.ceil(left))


# --- fixed-window counters (atomic increments on Redis) ---------------------

def counter_hit(key: str, window: int) -> int:
    """Count one event in a window that starts at the first event. Returns the count so far."""
    now = time.time()
    cache.add(f"{key}:until", now + window, window)
    if cache.add(key, 1, window):
        return 1
    try:
        return cache.incr(key)
    except ValueError:  # expired between add and incr
        cache.set(key, 1, window)
        cache.set(f"{key}:until", now + window, window)
        return 1


def counter_get(key: str) -> int:
    return cache.get(key) or 0


def counter_retry_after(key: str) -> int:
    return seconds_until(cache.get(f"{key}:until")) or 1


def counter_reset(key: str) -> None:
    cache.delete_many([key, f"{key}:until"])


# --- locks with a known expiry ----------------------------------------------

def lock(key: str, seconds: int) -> None:
    cache.set(key, time.time() + seconds, seconds)


def locked_for(key: str) -> int:
    """Seconds left on a lock, 0 if not locked."""
    return seconds_until(cache.get(key))
