"""Cashfree gateway: orders, server-side payment confirmation, webhooks and refund idempotency.

Cashfree is simulated by `FakeCashfree`, which stands in for `requests.request` and keeps orders,
payments and refunds in memory like the real API does.
"""
import base64
import hashlib
import hmac
import json
import re
import uuid
from decimal import Decimal
from unittest import mock

import requests
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.accounts.api import tokens_for
from apps.bookings import services
from apps.bookings.models import BookingStatus
from apps.bookings.tests import Fixtures

from .gateways import CashfreeGateway, get_gateway
from .models import Payment, WebhookEvent
from .tasks import process_refund

SECRET = "cfsk_test_secret"
CASHFREE = dict(PAYMENT_PROVIDER="cashfree", CASHFREE_APP_ID="TEST123", CASHFREE_SECRET_KEY=SECRET,
                CASHFREE_ENV="sandbox", CASHFREE_API_VERSION="2025-01-01", CASHFREE_RETURN_URL="")
WEBHOOK = "/api/v1/webhooks/cashfree"


class Resp:
    def __init__(self, status: int, payload):
        self.status_code, self._payload = status, payload
        self.text = json.dumps(payload)

    def json(self):
        return self._payload


class FakeCashfree:
    """Minimal in-memory Cashfree PG API."""

    def __init__(self):
        self.orders: dict[str, dict] = {}
        self.payments: dict[str, list[dict]] = {}
        self.refunds: dict[tuple[str, str], dict] = {}
        self.calls: list[tuple[str, str, dict | None]] = []
        self.refund_status = "SUCCESS"
        self.timeout_next_refund = False

    def __call__(self, method, url, json=None, headers=None, timeout=None):
        assert url.startswith("https://sandbox.cashfree.com/pg/"), url
        assert headers["x-client-id"] == "TEST123" and headers["x-client-secret"] == SECRET
        assert headers["x-api-version"] == "2025-01-01"
        path = url.removeprefix("https://sandbox.cashfree.com/pg")
        self.calls.append((method, path, json))
        if method == "POST" and path == "/orders":
            self.orders[json["order_id"]] = json
            return Resp(200, {"order_id": json["order_id"], "cf_order_id": "5001", "order_currency": "INR",
                              "order_status": "ACTIVE", "payment_session_id": f"session_{json['order_id']}"})
        if m := re.fullmatch(r"/orders/([^/]+)/payments", path):
            return Resp(200, self.payments.get(m[1], []))
        if m := re.fullmatch(r"/orders/([^/]+)/refunds", path):
            key = (m[1], json["refund_id"])
            if key in self.refunds:
                return Resp(409, {"code": "refund_already_exists", "message": "duplicate refund id"})
            self.refunds[key] = {"cf_refund_id": f"cf_{len(self.refunds) + 1}", "refund_id": json["refund_id"],
                                 "order_id": m[1], "refund_amount": json["refund_amount"],
                                 "refund_status": self.refund_status}
            if self.timeout_next_refund:
                self.timeout_next_refund = False
                raise requests.Timeout("read timed out")
            return Resp(200, self.refunds[key])
        if m := re.fullmatch(r"/orders/([^/]+)/refunds/([^/]+)", path):
            found = self.refunds.get((m[1], m[2]))
            return Resp(200, found) if found else Resp(404, {"code": "refund_not_found", "message": "not found"})
        raise AssertionError(f"unexpected Cashfree call {method} {path}")

    def pay(self, order_id, status="SUCCESS", cf_payment_id=7001):
        self.payments.setdefault(order_id, []).append({"cf_payment_id": cf_payment_id, "payment_status": status})

    def posted_refunds(self):
        return [c for c in self.calls if c[0] == "POST" and c[1].endswith("/refunds")]


def signed_post(client, event: dict, *, secret=SECRET, idem=None):
    body = json.dumps(event).encode()
    ts = "1766400000000"
    sig = base64.b64encode(hmac.new(secret.encode(), ts.encode() + body, hashlib.sha256).digest()).decode()
    headers = {"HTTP_X_WEBHOOK_SIGNATURE": sig, "HTTP_X_WEBHOOK_TIMESTAMP": ts}
    if idem:
        headers["HTTP_X_IDEMPOTENCY_KEY"] = idem
    return client.post(WEBHOOK, body, content_type="application/json", **headers)


def success_event(payment: Payment, amount=None, cf_payment_id=7001):
    return {"type": "PAYMENT_SUCCESS_WEBHOOK", "event_time": "2026-12-22T10:00:00+05:30", "data": {
        "order": {"order_id": payment.provider_order_id, "order_amount": float(amount or payment.amount)},
        "payment": {"cf_payment_id": cf_payment_id, "payment_status": "SUCCESS"}}}


@override_settings(**CASHFREE)
class CashfreeTestCase(Fixtures, TestCase):
    def setUp(self):
        self.make_world()
        self.cf = FakeCashfree()
        patcher = mock.patch("apps.payments.gateways.requests.request", side_effect=self.cf)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.customer_user = self.customer()
        self.booking = self.book(self.customer_user)
        self.payment = services.start_payment(self.booking.pk, self.booking.customer)
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens_for(self.booking.customer)['access']}")


class OrderTests(CashfreeTestCase):
    def test_order_created_with_customer_and_session_returned(self):
        self.assertEqual(self.payment.provider, "cashfree")
        sent = self.cf.orders[self.payment.provider_order_id]
        self.assertRegex(sent["order_id"], r"^[A-Za-z0-9_-]{3,45}$")
        self.assertEqual(Decimal(str(sent["order_amount"])), self.payment.amount)
        self.assertEqual(sent["order_currency"], "INR")
        self.assertEqual(sent["customer_details"]["customer_id"], f"u{self.customer_user.pk}")
        self.assertRegex(sent["customer_details"]["customer_phone"], r"^\d{10}$")
        self.assertEqual(self.payment.raw["session_id"], f"session_{sent['order_id']}")

        from .api import payment_payload
        data = payment_payload(self.payment)
        self.assertEqual((data["provider"], data["mode"]), ("cashfree", "sandbox"))
        self.assertEqual(data["session_id"], self.payment.raw["session_id"])


class VerifyTests(CashfreeTestCase):
    def verify(self):
        return self.client.post(f"/api/v1/payments/{self.payment.pk}/verify", {}, format="json")

    def test_pending_then_paid(self):
        self.cf.pay(self.payment.provider_order_id, status="PENDING")
        r = self.verify()
        self.assertEqual(r.status_code, 402, r.content)
        self.assertEqual(r.json()["error"]["code"], "PAYMENT_PENDING")

        self.cf.pay(self.payment.provider_order_id, status="SUCCESS", cf_payment_id=7002)
        r = self.verify()
        self.assertEqual(r.status_code, 200, r.content)
        self.payment.refresh_from_db()
        self.assertEqual((self.payment.status, self.payment.provider_payment_id), (Payment.Status.PAID, "7002"))
        self.booking.refresh_from_db()
        self.assertEqual(self.booking.status, BookingStatus.PENDING)

    def test_client_cannot_claim_payment_cashfree_has_not_seen(self):
        r = self.client.post(f"/api/v1/payments/{self.payment.pk}/verify",
                             {"razorpay_payment_id": "made_up"}, format="json")
        self.assertEqual(r.status_code, 402, r.content)
        self.assertEqual(r.json()["error"]["code"], "PAYMENT_NOT_COMPLETE")
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.CREATED)


class WebhookTests(CashfreeTestCase):
    def setUp(self):
        super().setUp()
        self.anon = APIClient()

    def test_success_webhook_confirms_once(self):
        r = signed_post(self.anon, success_event(self.payment), idem="evt-1")
        self.assertEqual(r.status_code, 200, r.content)
        r = signed_post(self.anon, success_event(self.payment), idem="evt-1")
        self.assertTrue(r.json().get("duplicate"))
        self.payment.refresh_from_db()
        self.assertEqual((self.payment.status, self.payment.provider_payment_id), (Payment.Status.PAID, "7001"))
        self.assertEqual(WebhookEvent.objects.filter(provider="cashfree").count(), 1)

    def test_bad_signature_rejected(self):
        r = signed_post(self.anon, success_event(self.payment), secret="wrong")
        self.assertEqual(r.status_code, 400)
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.CREATED)

    def test_amount_mismatch_is_not_confirmed(self):
        with self.assertLogs("apps.payments.api", "ERROR"):
            signed_post(self.anon, success_event(self.payment, amount=self.payment.amount - 1))
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.CREATED)

    def test_failed_then_success(self):
        signed_post(self.anon, {"type": "PAYMENT_FAILED_WEBHOOK", "data": {
            "order": {"order_id": self.payment.provider_order_id},
            "payment": {"cf_payment_id": 1, "payment_status": "FAILED",
                        "error_details": {"error_code": "TRANSACTION_DECLINED"}}}})
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.FAILED)
        signed_post(self.anon, success_event(self.payment, cf_payment_id=7003))
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.PAID)


class RefundTests(CashfreeTestCase):
    def setUp(self):
        super().setUp()
        self.cf.pay(self.payment.provider_order_id)
        self.client.post(f"/api/v1/payments/{self.payment.pk}/verify", {}, format="json")
        self.payment.refresh_from_db()
        self.refund = Payment.objects.create(kind=Payment.Kind.REFUND, amount=Decimal("400"), provider="cashfree",
                                             refund_of=self.payment, status=Payment.Status.PENDING, reason="Artist declined")

    def run_refund(self):
        process_refund(str(self.refund.pk))
        self.refund.refresh_from_db()

    def test_refund_uses_our_id_and_the_order(self):
        self.run_refund()
        self.assertEqual(self.refund.status, Payment.Status.REFUNDED)
        method, path, body = self.cf.posted_refunds()[0]
        self.assertEqual(path, f"/orders/{self.payment.provider_order_id}/refunds")
        self.assertEqual(body["refund_id"], str(self.refund.pk))
        self.assertEqual(Decimal(str(body["refund_amount"])), Decimal("400"))

    def test_timeout_after_cashfree_accepted_does_not_refund_twice(self):
        self.cf.timeout_next_refund = True
        with self.assertLogs("apps.payments.tasks", "ERROR"):
            self.run_refund()
        self.assertEqual(self.refund.status, Payment.Status.FAILED)
        self.run_refund()  # the retry finds the refund Cashfree already has
        self.assertEqual(self.refund.status, Payment.Status.REFUNDED)
        self.assertEqual(len(self.cf.posted_refunds()), 1)

    def test_pending_refund_settles_by_webhook(self):
        self.cf.refund_status = "PENDING"
        self.run_refund()
        self.assertEqual(self.refund.status, Payment.Status.PENDING)
        cf = self.cf.refunds[(self.payment.provider_order_id, str(self.refund.pk))]
        signed_post(APIClient(), {"type": "REFUND_STATUS_WEBHOOK", "data": {"refund": {**cf, "refund_status": "SUCCESS"}}})
        self.refund.refresh_from_db()
        self.assertEqual(self.refund.status, Payment.Status.REFUNDED)

    def test_cancelled_refund_is_retried_under_a_new_id(self):
        self.cf.refund_status = "CANCELLED"
        with self.assertLogs("apps.payments.refunds", "ERROR"):
            self.run_refund()
        self.assertEqual(self.refund.status, Payment.Status.FAILED)
        self.cf.refund_status = "SUCCESS"
        self.run_refund()
        self.assertEqual(self.refund.status, Payment.Status.REFUNDED)
        ids = [c[2]["refund_id"] for c in self.cf.posted_refunds()]
        self.assertEqual(ids, [str(self.refund.pk), f"{self.refund.pk}-r1"])
        # The webhook for the retried id still finds our refund.
        self.assertEqual(CashfreeGateway.base_refund_ref(ids[1]), str(self.refund.pk))


@override_settings(**CASHFREE, RAZORPAY_KEY_ID="rzp_test_x", RAZORPAY_KEY_SECRET="s", RAZORPAY_WEBHOOK_SECRET="w")
class ProviderRoutingTests(TestCase):
    def test_existing_payments_use_the_gateway_that_took_them(self):
        self.assertEqual(get_gateway().name, "cashfree")
        self.assertEqual(get_gateway("razorpay").name, "razorpay")

    def test_order_ids_are_valid_and_unique(self):
        a, b = CashfreeGateway._order_id("BME-1234-advance"), CashfreeGateway._order_id("BME-1234-advance")
        self.assertNotEqual(a, b)
        self.assertRegex(a, r"^[A-Za-z0-9_-]{3,45}$")
        self.assertLessEqual(len(CashfreeGateway.refund_ids(str(uuid.uuid4()))[-1]), 40)
