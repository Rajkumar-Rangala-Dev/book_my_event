"""No OTP codes, SMS text with codes, or full phone numbers in logs."""
from unittest import mock

import requests
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.core.privacy import mask_phone

from .services import SMSError, send_sms


class MaskPhoneTests(TestCase):
    def test_mask(self):
        self.assertEqual(mask_phone("+919876541234"), "+91******1234")
        self.assertEqual(mask_phone("9876541234"), "******1234")
        self.assertEqual(mask_phone(""), "")


class SmsLoggingTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_otp_request_logs_neither_code_nor_phone(self):
        with override_settings(OTP_DEBUG_ECHO=True), self.assertLogs(level="INFO") as logs:
            r = APIClient().post("/api/v1/auth/otp/request", {"phone": "9876541234"}, format="json")
        self.assertEqual(r.status_code, 202)
        output = "\n".join(logs.output)
        self.assertNotIn(r.json()["debug_code"], output)
        self.assertNotIn("9876541234", output)
        self.assertIn("+91******1234", output)

    @override_settings(SMS_PROVIDER="msg91", MSG91_AUTH_KEY="k", MSG91_OTP_TEMPLATE_ID="t")
    def test_provider_errors_do_not_carry_url_with_code(self):
        # requests puts the full URL (with ?mobile=...&otp=...) into its exception messages.
        leak = "Max retries exceeded with url: /api/v5/otp?template_id=t&mobile=919876541234&otp=482913"
        with mock.patch("apps.notifications.services.requests.post", side_effect=requests.ConnectionError(leak)):
            with self.assertRaises(SMSError) as ctx:
                send_sms("+919876541234", "482913 is your Prazio login code.", otp="482913")
        self.assertNotIn("482913", str(ctx.exception))
        self.assertNotIn("9876541234", str(ctx.exception))
        self.assertIsNone(ctx.exception.__cause__)
        self.assertTrue(ctx.exception.__suppress_context__)

    @override_settings(SMS_PROVIDER="msg91", MSG91_AUTH_KEY="k", MSG91_OTP_TEMPLATE_ID="t")
    def test_provider_http_error_is_sanitised(self):
        resp = mock.Mock(status_code=401)
        with mock.patch("apps.notifications.services.requests.post", return_value=resp):
            with self.assertRaises(SMSError) as ctx:
                send_sms("+919876541234", "482913 is your code", otp="482913")
        self.assertIn("HTTP 401", str(ctx.exception))
        self.assertNotIn("482913", str(ctx.exception))
