import secrets
import uuid
from decimal import Decimal

from django.conf import settings
from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateTimeRangeField, RangeOperators
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q

from apps.accounts.models import VerificationStatus
from apps.artists.models import ArtistProfile, Package
from apps.core.models import District, EventType, State, TimeStampedModel


class BookingStatus(models.TextChoices):
    HELD = "held", "Held (awaiting advance)"
    EXPIRED = "expired", "Expired"
    PENDING = "pending", "Pending (verification and artist)"
    CLOSED = "closed", "Closed (refunded)"
    CONFIRMED = "confirmed", "Confirmed"
    FULLY_PAID = "fully_paid", "Fully paid"
    IN_PROGRESS = "in_progress", "In progress"
    COMPLETED = "completed", "Completed"
    PAID_OUT = "paid_out", "Paid out"
    CANCELLED_BY_CUSTOMER = "cancelled_by_customer", "Cancelled by customer"
    CANCELLED_BY_ARTIST = "cancelled_by_artist", "Cancelled by artist"
    NO_SHOW_REPORTED = "no_show_reported", "No-show reported"
    NO_SHOW_CONFIRMED = "no_show_confirmed", "No-show confirmed"
    DISPUTED = "disputed", "Disputed"
    RESOLVED = "resolved", "Resolved"


# States in which the artist's time slot is reserved (PRD section 6).
SLOT_ACTIVE_STATES = {
    BookingStatus.HELD, BookingStatus.PENDING, BookingStatus.CONFIRMED,
    BookingStatus.FULLY_PAID, BookingStatus.IN_PROGRESS,
}

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    BookingStatus.HELD: {BookingStatus.PENDING, BookingStatus.EXPIRED, BookingStatus.CANCELLED_BY_CUSTOMER},
    BookingStatus.EXPIRED: {BookingStatus.PENDING},  # late payment re-reserve
    BookingStatus.PENDING: {BookingStatus.CONFIRMED, BookingStatus.CLOSED, BookingStatus.CANCELLED_BY_CUSTOMER},
    BookingStatus.CONFIRMED: {
        BookingStatus.FULLY_PAID, BookingStatus.CANCELLED_BY_CUSTOMER, BookingStatus.CANCELLED_BY_ARTIST,
        BookingStatus.NO_SHOW_REPORTED, BookingStatus.IN_PROGRESS,
    },
    BookingStatus.FULLY_PAID: {
        BookingStatus.IN_PROGRESS, BookingStatus.CANCELLED_BY_CUSTOMER, BookingStatus.CANCELLED_BY_ARTIST,
        BookingStatus.NO_SHOW_REPORTED, BookingStatus.COMPLETED,
    },
    BookingStatus.IN_PROGRESS: {BookingStatus.COMPLETED, BookingStatus.DISPUTED},
    BookingStatus.COMPLETED: {BookingStatus.PAID_OUT, BookingStatus.DISPUTED},
    BookingStatus.NO_SHOW_REPORTED: {BookingStatus.NO_SHOW_CONFIRMED, BookingStatus.RESOLVED, BookingStatus.COMPLETED},
    BookingStatus.DISPUTED: {BookingStatus.RESOLVED},
    BookingStatus.RESOLVED: {BookingStatus.PAID_OUT},
    BookingStatus.CLOSED: set(),
    BookingStatus.CANCELLED_BY_CUSTOMER: set(),
    BookingStatus.CANCELLED_BY_ARTIST: set(),
    BookingStatus.NO_SHOW_CONFIRMED: set(),
    BookingStatus.PAID_OUT: set(),
}


class ArtistResponse(models.TextChoices):
    PENDING = "pending", "Pending"
    ACCEPTED = "accepted", "Accepted"
    DECLINED = "declined", "Declined"
    EXPIRED = "expired", "No response"


def booking_reference() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "BME-" + "".join(secrets.choice(alphabet) for _ in range(6))


class Quote(TimeStampedModel):
    """Price calculated for an artist, package, time and venue. Locked once booked (PRD 5.3)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    customer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="quotes")
    artist = models.ForeignKey(ArtistProfile, on_delete=models.CASCADE, related_name="quotes")
    package = models.ForeignKey(Package, on_delete=models.PROTECT)
    event_type = models.CharField(max_length=30, choices=EventType.choices)
    start_at = models.DateTimeField()
    end_at = models.DateTimeField()
    venue_name = models.CharField(max_length=150)
    venue_address = models.TextField()
    venue_district = models.ForeignKey(District, null=True, blank=True, on_delete=models.PROTECT)
    venue_state = models.CharField(max_length=2, choices=State.choices)
    venue_lat = models.DecimalField(max_digits=9, decimal_places=6)
    venue_lng = models.DecimalField(max_digits=9, decimal_places=6)
    is_out_of_state = models.BooleanField(default=False)
    event_request = models.ForeignKey("EventRequest", null=True, blank=True, on_delete=models.SET_NULL, related_name="quotes")

    distance_km = models.DecimalField(max_digits=8, decimal_places=1)
    travel_minutes = models.PositiveIntegerField()
    distance_source = models.CharField(max_length=12)
    per_km_rate = models.DecimalField(max_digits=8, decimal_places=2)
    package_price = models.DecimalField(max_digits=10, decimal_places=2)
    travel_charge = models.DecimalField(max_digits=10, decimal_places=2)
    stay_charge = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0"))
    service_fee = models.DecimalField(max_digits=10, decimal_places=2)
    total = models.DecimalField(max_digits=10, decimal_places=2)
    advance_amount = models.DecimalField(max_digits=10, decimal_places=2)
    balance_amount = models.DecimalField(max_digits=10, decimal_places=2)
    expires_at = models.DateTimeField()

    class Meta:
        ordering = ["-created_at"]


def order_reference() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "BMO-" + "".join(secrets.choice(alphabet) for _ in range(6))


class Order(TimeStampedModel):
    """One checkout for one event: a singer plus any add-on musicians, paid with a single payment.

    Each artist still has their own Booking (own hold, acceptance, verification and cancellation).
    """

    class Plan(models.TextChoices):
        ADVANCE = "advance", "Pay advance now"
        FULL = "full", "Pay full amount now"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    reference = models.CharField(max_length=12, unique=True, default=order_reference)
    customer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="orders")
    payment_plan = models.CharField(max_length=8, choices=Plan.choices, default=Plan.ADVANCE)
    event_type = models.CharField(max_length=30, choices=EventType.choices)
    start_at = models.DateTimeField()
    venue_name = models.CharField(max_length=150)
    venue_address = models.TextField()
    venue_district = models.ForeignKey(District, null=True, blank=True, on_delete=models.PROTECT)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.reference} · {self.start_at:%Y-%m-%d}"


class Booking(TimeStampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    reference = models.CharField(max_length=12, unique=True, default=booking_reference)
    order = models.ForeignKey(Order, null=True, blank=True, on_delete=models.PROTECT, related_name="bookings")
    customer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="bookings")
    artist = models.ForeignKey(ArtistProfile, on_delete=models.PROTECT, related_name="bookings")
    quote = models.OneToOneField(Quote, on_delete=models.PROTECT, related_name="booking")
    package_name = models.CharField(max_length=100)
    event_type = models.CharField(max_length=30, choices=EventType.choices)
    start_at = models.DateTimeField(db_index=True)
    end_at = models.DateTimeField()
    venue_name = models.CharField(max_length=150)
    venue_address = models.TextField()
    venue_district = models.ForeignKey(District, null=True, blank=True, on_delete=models.PROTECT)
    venue_state = models.CharField(max_length=2, choices=State.choices)
    venue_lat = models.DecimalField(max_digits=9, decimal_places=6)
    venue_lng = models.DecimalField(max_digits=9, decimal_places=6)
    is_out_of_state = models.BooleanField(default=False)
    audience_size = models.PositiveIntegerField(null=True, blank=True)
    notes = models.TextField(blank=True, help_text="Song list, order of service, special requests")
    local_contact_name = models.CharField(max_length=120)
    local_contact_phone = models.CharField(max_length=16)

    status = models.CharField(max_length=24, choices=BookingStatus.choices, default=BookingStatus.HELD, db_index=True)
    verification_status = models.CharField(max_length=20, choices=VerificationStatus.choices, default=VerificationStatus.PENDING)
    artist_response = models.CharField(max_length=10, choices=ArtistResponse.choices, default=ArtistResponse.PENDING)
    hold_expires_at = models.DateTimeField(null=True, blank=True)
    artist_deadline = models.DateTimeField(null=True, blank=True)
    verification_deadline = models.DateTimeField(null=True, blank=True)
    balance_due_at = models.DateTimeField(null=True, blank=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    checked_in_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    package_price = models.DecimalField(max_digits=10, decimal_places=2)
    travel_charge = models.DecimalField(max_digits=10, decimal_places=2)
    stay_charge = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0"))
    service_fee = models.DecimalField(max_digits=10, decimal_places=2)
    total = models.DecimalField(max_digits=10, decimal_places=2)
    advance_amount = models.DecimalField(max_digits=10, decimal_places=2)
    balance_amount = models.DecimalField(max_digits=10, decimal_places=2)
    amount_paid = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0"))
    amount_refunded = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0"))
    cancellation_fee = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0"))

    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancellation_reason = models.CharField(max_length=255, blank=True)
    close_reason = models.CharField(max_length=255, blank=True)
    reminders_sent = models.JSONField(default=list, blank=True)
    version = models.PositiveIntegerField(default=1)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["artist", "status"]), models.Index(fields=["customer", "status"])]

    def __str__(self):
        return f"{self.reference} · {self.artist} · {self.start_at:%Y-%m-%d}"

    @property
    def is_slot_active(self):
        return self.status in SLOT_ACTIVE_STATES


class SlotReservation(models.Model):
    """Every claim on an artist's time. The exclusion constraint makes double booking impossible (PRD 9.3)."""

    class Kind(models.TextChoices):
        HOLD = "hold", "Hold (awaiting payment)"
        BOOKING = "booking", "Booking"
        BLOCK = "block", "Blocked by artist"

    artist = models.ForeignKey(ArtistProfile, on_delete=models.CASCADE, related_name="reservations")
    booking = models.OneToOneField(Booking, null=True, blank=True, on_delete=models.CASCADE, related_name="reservation")
    kind = models.CharField(max_length=8, choices=Kind.choices)
    time_range = DateTimeRangeField()
    is_active = models.BooleanField(default=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    note = models.CharField(max_length=120, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            ExclusionConstraint(
                name="no_overlapping_artist_reservations",
                expressions=[("artist", RangeOperators.EQUAL), ("time_range", RangeOperators.OVERLAPS)],
                condition=Q(is_active=True),
            ),
        ]
        indexes = [models.Index(fields=["artist", "is_active"])]

    def __str__(self):
        return f"{self.artist} {self.kind} {self.time_range}"


class BookingEvent(models.Model):
    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name="events")
    from_status = models.CharField(max_length=24, blank=True)
    to_status = models.CharField(max_length=24)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    actor_role = models.CharField(max_length=10, blank=True)
    reason = models.CharField(max_length=255, blank=True)
    data = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]


class EventVerification(TimeStampedModel):
    """Admin checklist for every booking (PRD 5.4)."""

    booking = models.OneToOneField(Booking, on_delete=models.CASCADE, related_name="event_verification")
    fast_track = models.BooleanField(default=False)
    customer_kyc_ok = models.BooleanField(default=False)
    organiser_call_done = models.BooleanField(default=False)
    venue_confirmed = models.BooleanField(default=False)
    reference_checked = models.BooleanField(default=False)
    travel_confirmed = models.BooleanField(default=False)
    local_contact_confirmed = models.BooleanField(default=False)
    status = models.CharField(max_length=20, choices=VerificationStatus.choices, default=VerificationStatus.PENDING)
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    notes = models.TextField(blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    def missing_checks(self) -> list[str]:
        required = ["customer_kyc_ok", "organiser_call_done", "venue_confirmed", "local_contact_confirmed"]
        if not self.fast_track:
            if self.booking.is_out_of_state:
                required.append("reference_checked")
        if self.booking.is_out_of_state or self.booking.stay_charge > 0:
            required.append("travel_confirmed")
        return [f for f in required if not getattr(self, f)]


class EventRequest(TimeStampedModel):
    """Out-of-state requests (PRD 5.6)."""

    class Status(models.TextChoices):
        REQUESTED = "requested", "Requested"
        UNDER_VERIFICATION = "under_verification", "Under verification"
        QUOTED = "quoted", "Quoted"
        REJECTED = "rejected", "Rejected"
        BOOKED = "booked", "Booked"
        WITHDRAWN = "withdrawn", "Withdrawn"

    customer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="event_requests")
    event_type = models.CharField(max_length=30, choices=EventType.choices)
    start_at = models.DateTimeField()
    end_at = models.DateTimeField()
    venue_name = models.CharField(max_length=150)
    venue_address = models.TextField()
    venue_city = models.CharField(max_length=80)
    venue_state_name = models.CharField(max_length=60)
    venue_lat = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    venue_lng = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    organiser_name = models.CharField(max_length=120)
    organiser_phone = models.CharField(max_length=16)
    church_name = models.CharField(max_length=150, blank=True)
    pastor_name = models.CharField(max_length=120, blank=True)
    pastor_phone = models.CharField(max_length=16, blank=True)
    preferred_artists = models.ManyToManyField(ArtistProfile, blank=True, related_name="event_requests")
    budget = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    audience_size = models.PositiveIntegerField(null=True, blank=True)
    travel_stay_arrangement = models.TextField(help_text="Who books travel and stay, and how")
    notes = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.REQUESTED)
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    review_notes = models.TextField(blank=True)
    # Filled by admin after verification and artist agreement, then "Issue quote" creates a Quote.
    quoted_artist = models.ForeignKey(ArtistProfile, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    quoted_package = models.ForeignKey(Package, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    quoted_travel_charge = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    quoted_stay_charge = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    verification_checklist = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at"]


class Review(TimeStampedModel):
    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name="reviews")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reviews_written")
    artist = models.ForeignKey(ArtistProfile, on_delete=models.CASCADE, related_name="reviews")
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    punctuality = models.PositiveSmallIntegerField(null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(5)])
    conduct = models.PositiveSmallIntegerField(null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(5)])
    text = models.TextField(blank=True)
    artist_reply = models.TextField(blank=True)
    is_hidden = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created_at"]
        unique_together = [("booking", "author")]


class Dispute(TimeStampedModel):
    class Status(models.TextChoices):
        OPEN = "open", "Open"
        RESOLVED = "resolved", "Resolved"

    class Resolution(models.TextChoices):
        FULL_REFUND = "full_refund", "Full refund to customer"
        PARTIAL_REFUND = "partial_refund", "Partial refund to customer"
        RELEASE_PAYOUT = "release_payout", "Release payout to artist"

    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name="disputes")
    raised_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    reason = models.TextField()
    evidence_links = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    resolution = models.CharField(max_length=20, choices=Resolution.choices, blank=True)
    refund_amount = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0"))
    apply_penalty = models.BooleanField(default=False)
    resolution_notes = models.TextField(blank=True)
    resolved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    resolved_at = models.DateTimeField(null=True, blank=True)


class CheckIn(models.Model):
    booking = models.OneToOneField(Booking, on_delete=models.CASCADE, related_name="check_in")
    lat = models.DecimalField(max_digits=9, decimal_places=6)
    lng = models.DecimalField(max_digits=9, decimal_places=6)
    distance_m = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)
