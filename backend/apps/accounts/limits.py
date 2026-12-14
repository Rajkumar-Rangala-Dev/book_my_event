"""Per-phone limits for OTP login (independent of IP).

Mobile carriers put many users behind one IP (CGNAT), so the IP throttles on the OTP endpoints are generous
and these per-phone limits do the real work. Counters live in the Django cache.
"""
import time

from django.core.cache import cache

from apps.core.exceptions import RateLimited
from apps.core.ratelimit import counter_hit, counter_reset, hashed, lock, locked_for, seconds_until

REQUEST_COOLDOWN = 60  # seconds between two codes for the same phone
REQUEST_LIMITS = ((3600, 5), (86400, 10))  # (window seconds, max codes)
VERIFY_MAX_FAILURES = 10  # wrong codes per phone within VERIFY_WINDOW, across codes
VERIFY_WINDOW = 3600
VERIFY_LOCK_SECONDS = 30 * 60


def _key(kind: str, phone: str) -> str:
    return f"otp:{kind}:{hashed(phone)}"


def _retry_message(seconds: int) -> str:
    if seconds < 120:
        return f"{seconds} seconds"
    minutes = -(-seconds // 60)
    if minutes < 120:
        return f"{minutes} minutes"
    return f"{-(-minutes // 60)} hours"


def check_and_record_request(phone: str) -> None:
    """Raise RateLimited, or record that a code is being sent to `phone`."""
    now = time.time()
    cooldown_key, log_key = _key("cooldown", phone), _key("sent", phone)
    # The atomic add is the gate: two requests for the same phone cannot both pass within the cooldown.
    if not cache.add(cooldown_key, now + REQUEST_COOLDOWN, REQUEST_COOLDOWN):
        wait = seconds_until(cache.get(cooldown_key), now) or 1
        raise RateLimited(f"Please wait {_retry_message(wait)} before requesting another code.", wait,
                          code="OTP_COOLDOWN")
    longest = max(w for w, _ in REQUEST_LIMITS)
    sent = sorted(t for t in (cache.get(log_key) or []) if t > now - longest)
    wait = 0
    for window, limit in REQUEST_LIMITS:
        recent = [t for t in sent if t > now - window]
        if len(recent) >= limit:
            # The oldest code that has to age out before the count drops below the limit.
            wait = max(wait, seconds_until(recent[len(recent) - limit] + window, now))
    if wait:
        cache.delete(cooldown_key)
        raise RateLimited(f"Too many codes requested for this number. Try again in {_retry_message(wait)}.",
                          wait, code="OTP_LIMIT")
    cache.set(log_key, [*sent, now], longest)


def check_verify_allowed(phone: str) -> None:
    wait = locked_for(_key("locked", phone))
    if wait:
        raise RateLimited(f"Too many wrong codes. Try again in {_retry_message(wait)}.", wait, code="OTP_LOCKED")


def record_verify_failure(phone: str) -> None:
    """Count a wrong code; lock the phone once VERIFY_MAX_FAILURES is reached (raises RateLimited)."""
    key = _key("failed", phone)
    if counter_hit(key, VERIFY_WINDOW) >= VERIFY_MAX_FAILURES:
        lock(_key("locked", phone), VERIFY_LOCK_SECONDS)
        counter_reset(key)
        check_verify_allowed(phone)


def record_verify_success(phone: str) -> None:
    counter_reset(_key("failed", phone))
