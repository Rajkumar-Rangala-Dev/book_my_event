import hashlib
import json
import logging

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import NotFound
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.artists.models import ArtistProfile, DepositLedger
from apps.bookings import services as booking_services
from apps.core.exceptions import NotAllowed, PaymentError

from .gateways import FakeGateway, get_gateway
from .models import Payment, WebhookEvent
from .refunds import apply_gateway_refund

logger = logging.getLogger(__name__)


class VerifyPaymentInput(serializers.Serializer):
    razorpay_order_id = serializers.CharField()
    razorpay_payment_id = serializers.CharField()
    razorpay_signature = serializers.CharField()


def payment_payload(p: Payment) -> dict:
    return {
        "id": str(p.id), "kind": p.kind, "amount": str(p.amount), "currency": p.currency, "status": p.status,
        "provider": p.provider, "order_id": p.provider_order_id, "key_id": p.raw.get("key_id"),
        "amount_paise": p.raw.get("amount_paise"),
    }


@transaction.atomic
def _confirm_deposit(payment_id, provider_payment_id, raw):
    payment = Payment.objects.select_for_update().get(pk=payment_id)
    if payment.status == Payment.Status.PAID:
        return payment
    artist = ArtistProfile.objects.select_for_update().get(pk=payment.artist_id)
    payment.status, payment.provider_payment_id = Payment.Status.PAID, provider_payment_id
    payment.raw = {**payment.raw, **(raw or {})}
    payment.save()
    first = not artist.deposit_entries.exists()
    artist.deposit_balance += payment.amount
    artist.save(update_fields=["deposit_balance"])
    DepositLedger.objects.create(artist=artist, entry=DepositLedger.Entry.PAID if first else DepositLedger.Entry.TOP_UP,
                                 amount=payment.amount, balance_after=artist.deposit_balance,
                                 reference=provider_payment_id)
    return payment


def confirm(payment: Payment, provider_payment_id: str, raw: dict | None = None) -> Payment:
    try:
        if payment.kind == Payment.Kind.DEPOSIT:
            return _confirm_deposit(payment.pk, provider_payment_id, raw)
        return booking_services.confirm_payment(payment.pk, provider_payment_id, raw)
    except IntegrityError:
        # The same provider payment was already recorded (e.g. webhook and client callback raced).
        payment.refresh_from_db()
        return payment


@extend_schema(request=VerifyPaymentInput, responses=OpenApiTypes.OBJECT)
class VerifyPaymentView(APIView):
    """Client callback after Razorpay Checkout succeeds."""

    permission_classes = [IsAuthenticated]

    def post(self, request, payment_id):
        payment = get_object_or_404(Payment, pk=payment_id)
        if payment.payer_id != request.user.pk:
            raise NotAllowed("This payment belongs to another user.")
        s = VerifyPaymentInput(data=request.data)
        s.is_valid(raise_exception=True)
        v = s.validated_data
        if v["razorpay_order_id"] != payment.provider_order_id:
            raise PaymentError("Order does not match this payment.")
        gateway = get_gateway()
        if not gateway.verify_payment_signature(v["razorpay_order_id"], v["razorpay_payment_id"], v["razorpay_signature"]):
            raise PaymentError("Payment signature could not be verified.")
        payment = confirm(payment, v["razorpay_payment_id"], {"verified_via": "checkout"})
        return Response(payment_payload(payment))


@method_decorator(csrf_exempt, name="dispatch")
@extend_schema(exclude=True)
class RazorpayWebhookView(APIView):
    permission_classes = [AllowAny]
    authentication_classes: list = []
    throttle_classes: list = []

    def post(self, request):
        body = request.body
        gateway = get_gateway()
        if not gateway.verify_webhook(body, request.headers.get("X-Razorpay-Signature", "")):
            logger.warning("Rejected webhook with bad signature")
            return Response({"ok": False}, status=400)
        event = json.loads(body)
        event_id = (request.headers.get("X-Razorpay-Event-Id") or event.get("id")
                    or "sha256:" + hashlib.sha256(body).hexdigest()[:64])
        # Recording the event and applying it commit together. If processing fails, nothing is recorded, we
        # answer 5xx and Razorpay's retry is processed again instead of being skipped as a duplicate.
        with transaction.atomic():
            try:
                with transaction.atomic():
                    WebhookEvent.objects.create(provider="razorpay", event_id=event_id[:80],
                                                event_type=event.get("event", "")[:60], payload=event)
            except IntegrityError:
                return Response({"ok": True, "duplicate": True})
            _process_event(event)
        return Response({"ok": True})


def _process_event(event: dict) -> None:
    kind = event.get("event")
    payload = event.get("payload") or {}
    entity = (payload.get("payment") or {}).get("entity") or {}
    if kind in ("payment.captured", "order.paid") and entity:
        payment = Payment.objects.filter(provider="razorpay", provider_order_id=entity.get("order_id")).first()
        if payment:
            confirm(payment, entity["id"], {"verified_via": "webhook"})
    elif kind == "payment.failed" and entity:
        _payment_failed(entity)
    elif kind in ("refund.processed", "refund.failed"):
        refund_entity = (payload.get("refund") or {}).get("entity") or {}
        refund = _find_refund(refund_entity)
        if refund is None:
            if kind == "refund.failed":
                logger.error("Refund FAILED at Razorpay for unknown refund %s (payment %s)",
                             refund_entity.get("id"), refund_entity.get("payment_id"))
            return
        apply_gateway_refund(refund, refund_entity.get("id", ""), "processed" if kind == "refund.processed" else "failed",
                             refund_entity)


def _find_refund(entity: dict) -> Payment | None:
    """Match on the Razorpay refund id, or on our refund id in the notes when the create call timed out
    before we stored the Razorpay id."""
    qs = Payment.objects.select_for_update().filter(kind=Payment.Kind.REFUND, provider="razorpay")
    refund = qs.filter(provider_refund_id=entity["id"]).first() if entity.get("id") else None
    ref = (entity.get("notes") or {}).get("refund_id")
    if refund is None and ref:
        try:
            refund = qs.filter(pk=ref, provider_refund_id="").first()
        except (ValueError, ValidationError):  # not one of our ids
            refund = None
    return refund


def _payment_failed(entity: dict) -> None:
    """A checkout attempt failed. The customer can retry in the same order, so a later capture still confirms
    the payment (confirm() only skips payments already PAID)."""
    payment = Payment.objects.select_for_update().filter(
        provider="razorpay", provider_order_id=entity.get("order_id") or "-").first()
    if payment is None or payment.status != Payment.Status.CREATED:
        return
    payment.status = Payment.Status.FAILED
    payment.raw = {**payment.raw, "last_failure": {
        "payment_id": entity.get("id"), "error_code": entity.get("error_code"),
        "error_description": entity.get("error_description"), "error_reason": entity.get("error_reason"),
    }}
    payment.save(update_fields=["status", "raw", "updated_at"])
    logger.info("Payment %s failed at Razorpay (%s)", payment.pk, entity.get("error_code"))


@extend_schema(exclude=True)
class SimulatePaymentView(APIView):
    """Local development only: completes a payment created with the fake gateway."""

    permission_classes = [IsAuthenticated]

    def post(self, request, payment_id):
        # Both conditions, checked on every request: a fake payment must never complete in production.
        if settings.DEBUG is not True or settings.PAYMENT_PROVIDER != "fake":
            raise NotFound()
        payment = get_object_or_404(Payment, pk=payment_id, payer=request.user, provider="fake")
        provider_payment_id = f"pay_fake_{payment.pk.hex[:12]}"
        signature = FakeGateway.sign(payment.provider_order_id, provider_payment_id)
        if not FakeGateway().verify_payment_signature(payment.provider_order_id, provider_payment_id, signature):
            raise PaymentError("Signature error")
        payment = confirm(payment, provider_payment_id, {"verified_via": "simulator"})
        return Response(payment_payload(payment))
