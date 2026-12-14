"""Razorpay webhook reliability, refund idempotency and the fake-payment guard."""
import hashlib
import hmac
import json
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

from .gateways import FakeGateway, RazorpayGateway
from .models import Payment, WebhookEvent
from .tasks import process_refund

WEBHOOK = "/api/v1/webhooks/razorpay"
RAZORPAY = dict(PAYMENT_PROVIDER="razorpay", RAZORPAY_KEY_ID="rzp_test_x", RAZORPAY_KEY_SECRET="key-secret",
                RAZORPAY_WEBHOOK_SECRET="webhook-secret")


def post_webhook(client, event: dict, event_id: str):
    body = json.dumps(event).encode()
    signature = hmac.new(b"webhook-secret", body, hashlib.sha256).hexdigest()
    return client.post(WEBHOOK, body, content_type="application/json", HTTP_X_RAZORPAY_SIGNATURE=signature,
                       HTTP_X_RAZORPAY_EVENT_ID=event_id)


def captured(order_id, payment_id="pay_rzp_1"):
    return {"event": "payment.captured",
            "payload": {"payment": {"entity": {"id": payment_id, "order_id": order_id, "status": "captured"}}}}


def paid_source(provider="fake"):
    return Payment.objects.create(kind=Payment.Kind.ADVANCE, amount=Decimal("1000"), provider=provider,
                                  provider_payment_id=f"pay_{uuid.uuid4().hex[:12]}", status=Payment.Status.PAID)


def pending_refund(src, **extra):
    return Payment.objects.create(kind=Payment.Kind.REFUND, amount=Decimal("400"), provider=src.provider,
                                  refund_of=src, status=Payment.Status.PENDING, reason="Artist declined", **extra)


@override_settings(**RAZORPAY)
class WebhookTests(Fixtures, TestCase):
    def setUp(self):
        self.make_world()
        self.client = APIClient()
        self.booking = self.book(self.customer())
        with override_settings(PAYMENT_PROVIDER="fake"):  # create the order without calling Razorpay
            self.payment = services.start_payment(self.booking.pk, self.booking.customer)
        Payment.objects.filter(pk=self.payment.pk).update(provider="razorpay")

    def test_bad_signature_rejected(self):
        body = json.dumps(captured(self.payment.provider_order_id)).encode()
        r = self.client.post(WEBHOOK, body, content_type="application/json", HTTP_X_RAZORPAY_SIGNATURE="nope")
        self.assertEqual(r.status_code, 400)

    def test_failed_processing_is_not_recorded_so_the_retry_applies_it(self):
        event = captured(self.payment.provider_order_id)
        with mock.patch("apps.payments.api.confirm", side_effect=RuntimeError("database hiccup")):
            with self.assertRaises(RuntimeError):
                post_webhook(self.client, event, "evt_1")
        self.assertFalse(WebhookEvent.objects.exists())
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.CREATED)

        r = post_webhook(self.client, event, "evt_1")  # Razorpay's retry
        self.assertEqual(r.json(), {"ok": True})
        self.payment.refresh_from_db()
        self.booking.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.PAID)
        self.assertEqual(self.booking.status, BookingStatus.PENDING)

        r = post_webhook(self.client, event, "evt_1")
        self.assertEqual(r.json(), {"ok": True, "duplicate": True})
        self.assertEqual(WebhookEvent.objects.count(), 1)

    def test_payment_failed_then_captured(self):
        failed = {"event": "payment.failed", "payload": {"payment": {"entity": {
            "id": "pay_rzp_bad", "order_id": self.payment.provider_order_id, "status": "failed",
            "error_code": "BAD_REQUEST_ERROR", "error_description": "UPI declined"}}}}
        self.assertEqual(post_webhook(self.client, failed, "evt_f").status_code, 200)
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.FAILED)
        self.assertEqual(self.payment.raw["last_failure"]["error_code"], "BAD_REQUEST_ERROR")
        # The customer retries in the same Razorpay order and succeeds.
        post_webhook(self.client, captured(self.payment.provider_order_id, "pay_rzp_ok"), "evt_c")
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.PAID)
        self.assertEqual(self.payment.provider_payment_id, "pay_rzp_ok")

    def test_refund_processed_matches_by_notes_when_create_call_timed_out(self):
        refund = pending_refund(paid_source("razorpay"))
        event = {"event": "refund.processed", "payload": {"refund": {"entity": {
            "id": "rfnd_rzp_1", "payment_id": refund.refund_of.provider_payment_id, "status": "processed",
            "notes": {"refund_id": str(refund.pk)}}}}}
        post_webhook(self.client, event, "evt_r1")
        refund.refresh_from_db()
        self.assertEqual(refund.status, Payment.Status.REFUNDED)
        self.assertEqual(refund.provider_refund_id, "rfnd_rzp_1")

    def test_refund_failed_is_flagged_for_admins(self):
        refund = pending_refund(paid_source("razorpay"), provider_refund_id="rfnd_rzp_2")
        event = {"event": "refund.failed", "payload": {"refund": {"entity": {
            "id": "rfnd_rzp_2", "payment_id": refund.refund_of.provider_payment_id, "status": "failed",
            "notes": {"refund_id": str(refund.pk)}}}}}
        with self.assertLogs("apps.payments.refunds", "ERROR") as logs:
            post_webhook(self.client, event, "evt_r2")
        refund.refresh_from_db()
        self.assertEqual(refund.status, Payment.Status.FAILED)
        self.assertIn(str(refund.pk), logs.output[0])


class RefundIdempotencyTests(TestCase):
    def test_timeout_after_gateway_accepted_does_not_refund_twice(self):
        src = paid_source()
        refund = pending_refund(src)
        original = FakeGateway.refund

        def accept_then_time_out(gateway, *args, **kwargs):
            original(gateway, *args, **kwargs)
            raise requests.Timeout("Read timed out")

        with mock.patch.object(FakeGateway, "refund", accept_then_time_out), self.assertLogs("apps.payments.tasks"):
            process_refund(str(refund.pk))
        refund.refresh_from_db()
        self.assertEqual(refund.status, Payment.Status.FAILED)

        process_refund(str(refund.pk))  # retry (Celery or the admin action)
        refund.refresh_from_db()
        self.assertEqual(refund.status, Payment.Status.REFUNDED)
        sent = FakeGateway.refunds[src.provider_payment_id]
        self.assertEqual(len(sent), 1)
        self.assertEqual(sent[0]["notes"]["refund_id"], str(refund.pk))
        self.assertEqual(sent[0]["receipt"], str(refund.pk))
        self.assertEqual(refund.provider_refund_id, sent[0]["id"])

    def test_pending_refund_waits_for_webhook(self):
        src = paid_source()
        refund = pending_refund(src)
        with mock.patch.object(FakeGateway, "refund_status", "pending"):
            process_refund(str(refund.pk))
            refund.refresh_from_db()
            self.assertEqual(refund.status, Payment.Status.PENDING)
            self.assertTrue(refund.provider_refund_id)
            process_refund(str(refund.pk))
        self.assertEqual(len(FakeGateway.refunds[src.provider_payment_id]), 1)
        refund.refresh_from_db()
        self.assertEqual(refund.status, Payment.Status.PENDING)

    def test_failed_gateway_refund_is_retried_with_a_new_refund(self):
        src = paid_source()
        refund = pending_refund(src)
        with mock.patch.object(FakeGateway, "refund_status", "failed"), self.assertLogs("apps.payments.refunds", "ERROR"):
            process_refund(str(refund.pk))
        refund.refresh_from_db()
        self.assertEqual(refund.status, Payment.Status.FAILED)
        process_refund(str(refund.pk))
        refund.refresh_from_db()
        self.assertEqual(refund.status, Payment.Status.REFUNDED)
        self.assertEqual(len(FakeGateway.refunds[src.provider_payment_id]), 2)

    @override_settings(**RAZORPAY)
    def test_razorpay_gateway_sends_notes_and_finds_existing_refund(self):
        gw = RazorpayGateway()
        gw._client = mock.Mock()
        gw._client.payment.fetch_multiple_refund.return_value = {"items": [
            {"id": "rfnd_old", "status": "failed", "notes": {"refund_id": "R1"}, "created_at": 1},
            {"id": "rfnd_live", "status": "pending", "notes": {"refund_id": "R1"}, "created_at": 2},
            {"id": "rfnd_other", "status": "processed", "notes": {"refund_id": "R2"}, "created_at": 3},
        ]}
        found = gw.find_refund("pay_1", "R1")
        self.assertEqual((found.refund_id, found.status), ("rfnd_live", "pending"))
        self.assertIsNone(gw.find_refund("pay_1", "R3"))

        gw._client.payment.refund.return_value = {"id": "rfnd_new", "status": "processed"}
        result = gw.refund("pay_1", Decimal("400"), {"refund_id": "R3"}, receipt="R3")
        self.assertEqual((result.refund_id, result.status), ("rfnd_new", "processed"))
        body = gw._client.payment.refund.call_args.args[1]
        self.assertEqual(body["notes"], {"refund_id": "R3"})
        self.assertEqual(body["receipt"], "R3")
        self.assertEqual(body["amount"], 40000)


class SimulatePaymentTests(Fixtures, TestCase):
    def setUp(self):
        self.make_world()
        self.booking = self.book(self.customer())
        self.payment = services.start_payment(self.booking.pk, self.booking.customer)
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens_for(self.booking.customer)['access']}")
        self.url = f"/api/v1/payments/{self.payment.pk}/simulate"

    def assertRefused(self):
        r = self.client.post(self.url)
        self.assertEqual(r.status_code, 404, r.content)
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.CREATED)

    def test_refused_when_debug_is_off(self):
        self.assertRefused()  # tests run with DEBUG=False and the fake gateway

    @override_settings(DEBUG=True, PAYMENT_PROVIDER="razorpay")
    def test_refused_with_real_gateway_even_in_debug(self):
        self.assertRefused()

    @override_settings(DEBUG=True)
    def test_allowed_in_debug_with_fake_gateway(self):
        r = self.client.post(self.url)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["status"], Payment.Status.PAID)
