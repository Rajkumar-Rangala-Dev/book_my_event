"""OTP login abuse protection: client IP detection, per-phone request limits and verify lockout."""
from unittest import mock

from django.core.cache import cache
from django.test import RequestFactory, TestCase, override_settings
from rest_framework.test import APIClient

from apps.core.ratelimit import ClientIPAnonRateThrottle, client_ip

from . import limits
from .models import PhoneOTP

REQUEST = "/api/v1/auth/otp/request"
VERIFY = "/api/v1/auth/otp/verify"


class Clock:
    """Controls time.time() for the limits and the local-memory cache expiry."""

    def __init__(self, start=1_800_000_000.0):
        self.now = start

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class ClientIPTests(TestCase):
    def setUp(self):
        self.rf = RequestFactory()

    def test_fly_client_ip_wins_over_spoofed_forwarded_for(self):
        r = self.rf.get("/", HTTP_FLY_CLIENT_IP="203.0.113.7", HTTP_X_FORWARDED_FOR="1.2.3.4, 10.0.0.1",
                        REMOTE_ADDR="172.16.0.2")
        self.assertEqual(client_ip(r), "203.0.113.7")

    def test_rightmost_forwarded_for_hop_without_fly_header(self):
        # The client sent "1.2.3.4"; our proxy appended the address it saw.
        r = self.rf.get("/", HTTP_X_FORWARDED_FOR="1.2.3.4, 198.51.100.9", REMOTE_ADDR="172.16.0.2")
        self.assertEqual(client_ip(r), "198.51.100.9")

    def test_remote_addr_fallback(self):
        self.assertEqual(client_ip(self.rf.get("/", REMOTE_ADDR="192.0.2.44")), "192.0.2.44")

    @override_settings(CLIENT_IP_HEADER="")
    def test_proxy_header_can_be_disabled(self):
        r = self.rf.get("/", HTTP_FLY_CLIENT_IP="203.0.113.7", REMOTE_ADDR="192.0.2.44")
        self.assertEqual(client_ip(r), "192.0.2.44")

    def test_throttles_use_client_ip(self):
        r = self.rf.get("/", HTTP_FLY_CLIENT_IP="203.0.113.7", HTTP_X_FORWARDED_FOR="9.9.9.9")
        self.assertEqual(ClientIPAnonRateThrottle().get_ident(r), "203.0.113.7")


class OTPLimitTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.clock = Clock()
        patcher = mock.patch("time.time", self.clock)
        patcher.start()
        self.addCleanup(patcher.stop)

    def request_code(self, phone="9876500001", ip="203.0.113.10", **extra):
        with override_settings(OTP_DEBUG_ECHO=True):
            return self.client.post(REQUEST, {"phone": phone}, format="json", HTTP_FLY_CLIENT_IP=ip, **extra)

    def verify(self, code, phone="9876500001", ip="203.0.113.10"):
        return self.client.post(VERIFY, {"phone": phone, "code": code}, format="json", HTTP_FLY_CLIENT_IP=ip)

    def assertLimited(self, r, code, low, high):
        self.assertEqual(r.status_code, 429, r.content)
        err = r.json()["error"]
        self.assertEqual(err["code"], code)
        self.assertGreaterEqual(err["details"]["retry_after"], low)
        self.assertLessEqual(err["details"]["retry_after"], high)
        self.assertEqual(r["Retry-After"], str(err["details"]["retry_after"]))

    def test_cooldown_between_codes_for_same_phone(self):
        self.assertEqual(self.request_code().status_code, 202)
        self.clock.advance(20)
        self.assertLimited(self.request_code(ip="198.51.100.1"), "OTP_COOLDOWN", 39, 40)
        self.assertEqual(self.request_code(phone="9876500002").status_code, 202)  # other phones unaffected
        self.clock.advance(41)
        self.assertEqual(self.request_code().status_code, 202)

    def test_five_codes_per_hour(self):
        for _ in range(5):
            self.assertEqual(self.request_code().status_code, 202)
            self.clock.advance(61)
        # First code was sent 5 * 61 s ago; it ages out of the hour after another 3600 - 305 s.
        self.assertLimited(self.request_code(), "OTP_LIMIT", 3294, 3295)
        # A refused request does not start a cooldown or count towards the limit.
        self.clock.advance(3296)
        self.assertEqual(self.request_code().status_code, 202)

    def test_ten_codes_per_day(self):
        for _ in range(2):
            for _ in range(5):
                self.assertEqual(self.request_code().status_code, 202)
                self.clock.advance(61)
            self.clock.advance(3600)
        r = self.request_code()
        self.assertLimited(r, "OTP_LIMIT", 86400 - 2 * 3600 - 10 * 61 - 1, 86400 - 2 * 3600 - 10 * 61)

    def test_ip_limit_is_independent_of_spoofed_forwarded_for(self):
        for n in range(30):
            r = self.request_code(phone=f"98765{n:05d}", HTTP_X_FORWARDED_FOR=f"10.0.0.{n}")
            self.assertEqual(r.status_code, 202, r.content)
        r = self.request_code(phone="9876511111", HTTP_X_FORWARDED_FOR="10.9.9.9")
        self.assertEqual(r.status_code, 429)
        self.assertEqual(r.json()["error"]["code"], "THROTTLED")
        self.assertGreater(r.json()["error"]["details"]["retry_after"], 0)
        self.assertIn("Retry-After", r)
        # Another client IP (e.g. another carrier gateway) is not affected.
        self.assertEqual(self.request_code(phone="9876511111", ip="203.0.113.99").status_code, 202)

    def test_verify_locks_phone_after_ten_failures_across_codes(self):
        code = self.request_code().json()["debug_code"]
        wrong = "000000" if code != "000000" else "111111"
        for i in range(9):
            if i == 5:  # the first code is used up after 5 attempts; failures keep counting across codes
                self.clock.advance(61)
                code = self.request_code().json()["debug_code"]
                wrong = "000000" if code != "000000" else "111111"
            self.assertEqual(self.verify(wrong).status_code, 400)
        self.assertLimited(self.verify(wrong), "OTP_LOCKED", 1799, 1800)
        # Even a fresh, correct code is refused while locked, from any IP.
        self.clock.advance(61)
        code = self.request_code().json()["debug_code"]
        self.assertLimited(self.verify(code, ip="198.51.100.2"), "OTP_LOCKED", 1, 1800 - 61)
        self.clock.advance(30 * 60)
        r = self.verify(code)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIn("access", r.json())

    def test_success_resets_failure_count(self):
        code = self.request_code().json()["debug_code"]
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(4):
            self.verify(wrong)
        self.assertEqual(self.verify(code).status_code, 200)
        self.assertEqual(cache.get(limits._key("failed", "+919876500001")), None)

    def test_attempts_per_code_still_limited(self):
        code = self.request_code().json()["debug_code"]
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(PhoneOTP.MAX_ATTEMPTS):
            self.verify(wrong)
        self.assertEqual(self.verify(code).status_code, 400)  # code burned, phone not locked yet
        self.assertEqual(PhoneOTP.objects.get(phone="+919876500001").attempts, PhoneOTP.MAX_ATTEMPTS)
