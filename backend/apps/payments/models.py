import uuid
from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.core.models import TimeStampedModel


class Payment(TimeStampedModel):
    class Kind(models.TextChoices):
        ADVANCE = "advance", "Advance"
        BALANCE = "balance", "Balance"
        FULL = "full", "Full amount"
        DEPOSIT = "deposit", "Artist security deposit"
        REFUND = "refund", "Refund"

    class Status(models.TextChoices):
        CREATED = "created", "Created"
        PAID = "paid", "Paid"
        FAILED = "failed", "Failed"
        REFUNDED = "refunded", "Refunded"
        PENDING = "pending", "Pending"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    booking = models.ForeignKey("bookings.Booking", null=True, blank=True, on_delete=models.PROTECT, related_name="payments")
    # A single payment covering every booking in a multi-artist order.
    order = models.ForeignKey("bookings.Order", null=True, blank=True, on_delete=models.PROTECT, related_name="payments")
    artist = models.ForeignKey("artists.ArtistProfile", null=True, blank=True, on_delete=models.PROTECT, related_name="payments")
    payer = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    provider = models.CharField(max_length=12)
    provider_order_id = models.CharField(max_length=64, blank=True, db_index=True)
    provider_payment_id = models.CharField(max_length=64, blank=True, db_index=True)
    provider_refund_id = models.CharField(max_length=64, blank=True)
    refund_of = models.ForeignKey("self", null=True, blank=True, on_delete=models.PROTECT, related_name="refunds")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.CREATED)
    reason = models.CharField(max_length=255, blank=True)
    raw = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["provider", "provider_payment_id"],
                condition=~models.Q(provider_payment_id=""),
                name="unique_provider_payment",
            )
        ]

    def __str__(self):
        return f"{self.kind} ₹{self.amount} [{self.status}]"


class Payout(TimeStampedModel):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PAID = "paid", "Paid"
        ON_HOLD = "on_hold", "On hold"

    booking = models.OneToOneField("bookings.Booking", on_delete=models.PROTECT, related_name="payout", null=True, blank=True)
    artist = models.ForeignKey("artists.ArtistProfile", on_delete=models.PROTECT, related_name="payouts")
    gross = models.DecimalField(max_digits=10, decimal_places=2, help_text="Performance fee + travel + stay, or cancellation share")
    commission = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0"))
    penalty_deducted = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0"))
    net = models.DecimalField(max_digits=10, decimal_places=2)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    provider_ref = models.CharField(max_length=64, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    notes = models.CharField(max_length=255, blank=True)


class IdempotencyKey(models.Model):
    key = models.CharField(max_length=80)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    endpoint = models.CharField(max_length=80)
    response_status = models.PositiveSmallIntegerField()
    response_body = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [("key", "user", "endpoint")]


class WebhookEvent(models.Model):
    provider = models.CharField(max_length=12)
    event_id = models.CharField(max_length=80)
    event_type = models.CharField(max_length=60)
    payload = models.JSONField()
    processed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [("provider", "event_id")]
