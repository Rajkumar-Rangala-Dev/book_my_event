import json
import logging

from django.conf import settings
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.artists.models import ArtistProfile, DepositLedger
from apps.bookings import services as booking_services
from apps.core.exceptions import DomainError, NotAllowed, PaymentError

from .gateways import FakeGateway, get_gateway
from .models import Payment, WebhookEvent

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
        event_id = request.headers.get("X-Razorpay-Event-Id") or event.get("id") or ""
        try:
            with transaction.atomic():
                WebhookEvent.objects.create(provider="razorpay", event_id=event_id, event_type=event.get("event", ""),
                                            payload=event)
        except IntegrityError:
            return Response({"ok": True, "duplicate": True})

        kind = event.get("event")
        entity = event.get("payload", {}).get("payment", {}).get("entity", {})
        if kind in ("payment.captured", "order.paid") and entity:
            payment = Payment.objects.filter(provider="razorpay", provider_order_id=entity.get("order_id")).first()
            if payment:
                confirm(payment, entity["id"], {"verified_via": "webhook"})
        elif kind == "refund.processed":
            refund = event.get("payload", {}).get("refund", {}).get("entity", {})
            Payment.objects.filter(provider_refund_id=refund.get("id")).update(status=Payment.Status.REFUNDED)
        return Response({"ok": True})


@extend_schema(exclude=True)
class SimulatePaymentView(APIView):
    """Local development only: completes a payment created with the fake gateway."""

    permission_classes = [IsAuthenticated]

    def post(self, request, payment_id):
        if not settings.DEBUG or settings.PAYMENT_PROVIDER != "fake":
            raise DomainError("Not available.", code="NOT_FOUND")
        payment = get_object_or_404(Payment, pk=payment_id, payer=request.user)
        provider_payment_id = f"pay_fake_{payment.pk.hex[:12]}"
        signature = FakeGateway.sign(payment.provider_order_id, provider_payment_id)
        if not FakeGateway().verify_payment_signature(payment.provider_order_id, provider_payment_id, signature):
            raise PaymentError("Signature error")
        payment = confirm(payment, provider_payment_id, {"verified_via": "simulator"})
        return Response(payment_payload(payment))
