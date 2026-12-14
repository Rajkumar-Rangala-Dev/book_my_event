"""Booking engine. Every state change goes through this module (PRD sections 5, 6, 9).

Locking order, used everywhere to avoid deadlocks:
    artist row  ->  booking row  ->  payment row
"""
import logging
from datetime import datetime, timedelta
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.backends.postgresql.psycopg_any import DateTimeTZRange
from django.db.models import Q, Sum
from django.utils import timezone

from apps.accounts.models import User, VerificationStatus
from apps.artists.models import ArtistProfile, DepositLedger, Package, Penalty, Strike
from apps.core.exceptions import DomainError, InvalidTransition, NotAllowed, SlotUnavailable
from apps.core.geo import haversine_km
from apps.core.models import SERVICE_STATES, District, State
from apps.notifications.services import notify
from apps.payments.models import Payment, Payout
from apps.policies.models import get_policy

from . import pricing
from .models import (
    ALLOWED_TRANSITIONS, SLOT_ACTIVE_STATES, ArtistResponse, Booking, BookingEvent, BookingStatus, CheckIn, Dispute,
    EventRequest, EventVerification, Quote, Review, SlotReservation,
)

logger = logging.getLogger(__name__)
QUOTE_TTL = timedelta(minutes=30)
OUT_OF_STATE_QUOTE_TTL = timedelta(hours=72)
ZERO = Decimal("0")


# --------------------------------------------------------------------------- helpers

def _fmt(dt):
    return timezone.localtime(dt).strftime("%d %b %Y, %I:%M %p")


def _role(user):
    if user is None:
        return "system"
    return "admin" if user.is_staff else user.role


def notify_target(booking: Booking, user: User, *, order: bool = False) -> dict:
    """Where a booking notification opens for this recipient: `link` (website path) and `data` (for mobile apps,
    so they can route without parsing URLs). `order=True` sends customers to the whole order when there is one."""
    if user.pk == booking.artist.user_id:
        return {"link": f"/artist/bookings/{booking.pk}",
                "data": {"type": "booking", "id": str(booking.pk), "role": "artist"}}
    if order and booking.order_id:
        return {"link": f"/orders/{booking.order_id}",
                "data": {"type": "order", "id": str(booking.order_id), "role": "customer",
                         "booking_id": str(booking.pk)}}
    data = {"type": "booking", "id": str(booking.pk), "role": "customer"}
    if booking.order_id:
        data["order_id"] = str(booking.order_id)
    return {"link": f"/bookings/{booking.pk}", "data": data}


def earnings_target(booking: Booking | None = None) -> dict:
    data = {"type": "earnings", "role": "artist"}
    if booking is not None:
        data["booking_id"] = str(booking.pk)
    return {"link": "/artist/earnings", "data": data}


def _lock_artist(artist_id) -> ArtistProfile:
    return ArtistProfile.objects.select_for_update().get(pk=artist_id)


def _lock_booking(booking_id) -> Booking:
    """Lock artist then booking, in that order."""
    artist_id = Booking.objects.values_list("artist_id", flat=True).get(pk=booking_id)
    _lock_artist(artist_id)
    return Booking.objects.select_for_update().select_related("artist__user", "customer").get(pk=booking_id)


def transition(booking: Booking, to_status: str, actor=None, reason: str = "", **data) -> Booking:
    """Move a locked booking to a new state, if allowed, and record it in the audit log."""
    if to_status not in ALLOWED_TRANSITIONS.get(booking.status, set()):
        raise InvalidTransition(
            f"Booking is {booking.get_status_display().lower()} and cannot move to {to_status}.",
            details={"from": booking.status, "to": to_status},
        )
    previous = booking.status
    booking.status = to_status
    booking.version += 1
    booking.save()
    BookingEvent.objects.create(
        booking=booking, from_status=previous, to_status=to_status,
        actor=actor if isinstance(actor, User) else None, actor_role=_role(actor), reason=reason[:255],
        data={k: str(v) for k, v in data.items()},
    )
    return booking


def _release_slot(booking: Booking):
    SlotReservation.objects.filter(booking=booking, is_active=True).update(is_active=False)


def reserved_range(artist: ArtistProfile, start, end, travel_minutes: int) -> DateTimeTZRange:
    pad = timedelta(minutes=travel_minutes + artist.buffer_minutes)
    return DateTimeTZRange(start - pad, end + pad, "[)")


def _active_claims(artist_id, time_range):
    now = timezone.now()
    return SlotReservation.objects.filter(artist_id=artist_id, is_active=True, time_range__overlap=time_range).filter(
        ~Q(kind=SlotReservation.Kind.HOLD) | Q(expires_at__gt=now)
    )


def _conflicts_with_rules(artist: ArtistProfile, start, end) -> bool:
    """True if the event overlaps a recurring weekly unavailability (in IST)."""
    local_start, local_end = timezone.localtime(start), timezone.localtime(end)
    day = local_start.date()
    while day <= local_end.date():
        for rule in artist.availability_rules.filter(weekday=day.weekday()):
            tz = local_start.tzinfo
            r_start = datetime.combine(day, rule.start_time, tzinfo=tz)
            r_end = datetime.combine(day, rule.end_time, tzinfo=tz)
            if r_start < local_end and local_start < r_end:
                return True
        day += timedelta(days=1)
    return False


def _bookings_that_day(artist: ArtistProfile, start) -> int:
    local = timezone.localtime(start)
    day_start = local.replace(hour=0, minute=0, second=0, microsecond=0)
    return Booking.objects.filter(
        artist=artist, status__in=SLOT_ACTIVE_STATES,
        start_at__gte=day_start, start_at__lt=day_start + timedelta(days=1),
    ).exclude(status=BookingStatus.HELD, hold_expires_at__lt=timezone.now()).count()


def artist_is_free(artist: ArtistProfile, start, end, travel_minutes: int = 0) -> bool:
    if _conflicts_with_rules(artist, start, end):
        return False
    if _bookings_that_day(artist, start) >= artist.max_bookings_per_day:
        return False
    return not _active_claims(artist.pk, reserved_range(artist, start, end, travel_minutes)).exists()


# --------------------------------------------------------------------------- quotes

def create_quote(
    customer: User, artist: ArtistProfile, package: Package, *, event_type: str, start_at, venue_name: str,
    venue_address: str, venue_state: str, venue_lat, venue_lng, venue_district: District | None = None,
    event_request: EventRequest | None = None, travel_override=None, stay_override=None,
) -> Quote:
    if customer.role != User.Role.CUSTOMER:
        raise NotAllowed("Only customer accounts can book artists.")
    if customer.is_suspended:
        raise NotAllowed("Your account is suspended. Please contact support.")
    if not artist.is_bookable:
        raise DomainError("This artist is not available for booking.", code="ARTIST_UNAVAILABLE")
    if not artist.deposit_ok():
        raise DomainError("This artist is not accepting new bookings right now.", code="ARTIST_UNAVAILABLE")
    if package.artist_id != artist.pk or not package.is_active:
        raise DomainError("Choose one of this artist's packages.", code="INVALID_PACKAGE")
    if package.event_types and event_type not in package.event_types:
        raise DomainError("This package is not offered for that event type.", code="INVALID_PACKAGE")

    now = timezone.now()
    if timezone.is_naive(start_at):
        start_at = timezone.make_aware(start_at)
    end_at = start_at + timedelta(minutes=package.duration_minutes)
    if end_at - start_at > timedelta(hours=get_policy("max_event_hours")):
        raise DomainError("The event is longer than allowed for one booking.", code="INVALID_TIME")
    if start_at < now + timedelta(hours=get_policy("min_notice_hours")):
        raise DomainError(
            f"Bookings must be made at least {get_policy('min_notice_hours')} hours before the event. "
            "Please contact us for urgent requests.", code="TOO_SOON",
        )

    out_of_state = venue_state not in SERVICE_STATES
    if out_of_state:
        if event_request is None or event_request.status != EventRequest.Status.UNDER_VERIFICATION:
            raise DomainError(
                "Events outside Andhra Pradesh and Telangana are by request only. Please submit an event request.",
                code="OUT_OF_STATE_REQUEST_ONLY",
            )
        if not artist.accepts_out_of_state:
            raise DomainError("This artist does not travel outside AP and Telangana.", code="ARTIST_UNAVAILABLE")
    elif not artist.serves_district(venue_district):
        raise DomainError("This artist does not serve the venue's district.", code="OUTSIDE_SERVICE_AREA")

    price = pricing.calculate(
        artist, package.price, venue_lat, venue_lng, start_at, end_at,
        travel_override=travel_override, stay_override=stay_override,
    )
    if not artist_is_free(artist, start_at, end_at, price.route.duration_minutes):
        raise SlotUnavailable("This artist is not available at that time. Please pick another time or artist.")

    return Quote.objects.create(
        customer=customer, artist=artist, package=package, event_type=event_type,
        start_at=start_at, end_at=end_at, venue_name=venue_name, venue_address=venue_address,
        venue_district=venue_district, venue_state=venue_state, venue_lat=venue_lat, venue_lng=venue_lng,
        is_out_of_state=out_of_state, event_request=event_request,
        distance_km=price.route.distance_km, travel_minutes=price.route.duration_minutes,
        distance_source=price.route.source, per_km_rate=price.per_km_rate, package_price=price.package_price,
        travel_charge=price.travel_charge, stay_charge=price.stay_charge, service_fee=price.service_fee,
        total=price.total, advance_amount=price.advance_amount, balance_amount=price.balance_amount,
        expires_at=now + (OUT_OF_STATE_QUOTE_TTL if out_of_state else QUOTE_TTL),
    )


# --------------------------------------------------------------------------- hold

def _expire_stale_holds(artist_id):
    """Called with the artist row locked."""
    now = timezone.now()
    stale = SlotReservation.objects.filter(
        artist_id=artist_id, kind=SlotReservation.Kind.HOLD, is_active=True, expires_at__lte=now
    ).select_related("booking")
    for res in stale:
        res.is_active = False
        res.save(update_fields=["is_active"])
        if res.booking_id:
            booking = Booking.objects.select_for_update().get(pk=res.booking_id)
            if booking.status == BookingStatus.HELD:
                transition(booking, BookingStatus.EXPIRED, reason="Advance not paid within the hold time")


@transaction.atomic
def create_booking(customer: User, quote: Quote, *, local_contact_name: str, local_contact_phone: str,
                   notes: str = "", audience_size: int | None = None) -> Booking:
    if quote.customer_id != customer.pk:
        raise NotAllowed("This quote belongs to another customer.")
    if Booking.objects.filter(quote=quote).exists():
        raise DomainError("This quote has already been used. Please get a new quote.", code="QUOTE_USED")
    if quote.expires_at < timezone.now():
        raise DomainError("This quote has expired. Please get a new quote.", code="QUOTE_EXPIRED")
    kyc = getattr(customer, "customer_verification", None)
    if kyc and kyc.status == VerificationStatus.REJECTED:
        raise NotAllowed("Your verification was not approved, so we cannot accept bookings from this account.")

    artist = _lock_artist(quote.artist_id)
    if not artist.is_bookable or not artist.deposit_ok():
        raise DomainError("This artist is not available for booking.", code="ARTIST_UNAVAILABLE")
    _expire_stale_holds(artist.pk)

    hold_until = timezone.now() + timedelta(minutes=get_policy("hold_minutes"))
    booking = Booking.objects.create(
        customer=customer, artist=artist, quote=quote, package_name=quote.package.name,
        event_type=quote.event_type, start_at=quote.start_at, end_at=quote.end_at,
        venue_name=quote.venue_name, venue_address=quote.venue_address, venue_district=quote.venue_district,
        venue_state=quote.venue_state, venue_lat=quote.venue_lat, venue_lng=quote.venue_lng,
        is_out_of_state=quote.is_out_of_state, audience_size=audience_size, notes=notes,
        local_contact_name=local_contact_name, local_contact_phone=local_contact_phone,
        status=BookingStatus.HELD, hold_expires_at=hold_until,
        package_price=quote.package_price, travel_charge=quote.travel_charge, stay_charge=quote.stay_charge,
        service_fee=quote.service_fee, total=quote.total, advance_amount=quote.advance_amount,
        balance_amount=quote.balance_amount,
    )
    try:
        with transaction.atomic():
            SlotReservation.objects.create(
                artist=artist, booking=booking, kind=SlotReservation.Kind.HOLD, expires_at=hold_until,
                time_range=reserved_range(artist, quote.start_at, quote.end_at, quote.travel_minutes),
            )
    except IntegrityError:
        raise SlotUnavailable("Someone just booked this artist for an overlapping time. Please pick another time.")
    BookingEvent.objects.create(booking=booking, to_status=BookingStatus.HELD, actor=customer,
                                actor_role=_role(customer), reason="Slot held for advance payment")
    if quote.event_request_id:
        EventRequest.objects.filter(pk=quote.event_request_id).update(status=EventRequest.Status.BOOKED)
    return booking


# --------------------------------------------------------------------------- payments

def payment_amount_due(booking: Booking) -> tuple[str, Decimal]:
    if booking.status == BookingStatus.HELD:
        return Payment.Kind.ADVANCE, booking.advance_amount
    owed = booking.total - (booking.amount_paid - booking.amount_refunded)
    if booking.status == BookingStatus.CONFIRMED and owed > 0:
        return Payment.Kind.BALANCE, owed
    raise InvalidTransition("Nothing is due for this booking right now.")


@transaction.atomic
def start_payment(booking_id, payer: User, plan: str = "advance") -> Payment:
    """Create a gateway order for what is due now. `plan="full"` pays the whole amount up front."""
    from apps.payments.gateways import get_gateway

    booking = _lock_booking(booking_id)
    if booking.customer_id != payer.pk:
        raise NotAllowed("Only the customer can pay for this booking.")
    if booking.order_id and booking.status == BookingStatus.HELD:
        raise DomainError("This booking is part of an order. Pay for the whole order.", code="PAY_ORDER")
    if booking.status == BookingStatus.HELD and booking.hold_expires_at < timezone.now():
        raise DomainError("The hold has expired. Please start a new booking.", code="HOLD_EXPIRED")
    kind, amount = payment_amount_due(booking)
    if kind == Payment.Kind.ADVANCE and plan == "full":
        kind, amount = Payment.Kind.FULL, booking.total
    existing = booking.payments.filter(kind=kind, status=Payment.Status.CREATED, amount=amount).first()
    if existing:
        return existing
    gateway = get_gateway()
    order = gateway.create_order(amount, receipt=f"{booking.reference}-{kind}",
                                 notes={"booking": booking.reference, "kind": kind})
    return Payment.objects.create(
        booking=booking, payer=payer, kind=kind, amount=amount, provider=gateway.name,
        provider_order_id=order.order_id, raw={"key_id": order.key_id, "amount_paise": order.amount_paise},
    )


@transaction.atomic
def confirm_payment(payment_id, provider_payment_id: str, raw: dict | None = None) -> Payment:
    """Idempotent: called from client callback and from webhooks."""
    booking_id, order_id = Payment.objects.values_list("booking_id", "order_id").get(pk=payment_id)
    if order_id:
        from .orders import confirm_order_payment

        return confirm_order_payment(payment_id, order_id, provider_payment_id, raw)
    booking = _lock_booking(booking_id)
    payment = Payment.objects.select_for_update().get(pk=payment_id)
    if payment.status == Payment.Status.PAID:
        return payment
    payment.status = Payment.Status.PAID
    payment.provider_payment_id = provider_payment_id
    payment.raw = {**payment.raw, **(raw or {})}
    payment.save()
    booking.amount_paid += payment.amount
    booking.save(update_fields=["amount_paid", "updated_at"])

    if payment.kind in (Payment.Kind.ADVANCE, Payment.Kind.FULL):
        _on_advance_paid(booking, payment)
    elif payment.kind == Payment.Kind.BALANCE:
        if booking.status == BookingStatus.CONFIRMED:
            transition(booking, BookingStatus.FULLY_PAID, payment.payer, "Balance paid")
        else:
            _refund(booking, payment.amount, "Balance received after booking ended", [payment])
    return payment


def _on_advance_paid(booking: Booking, payment: Payment, amount: Decimal | None = None):
    """Advance or full payment received for a held booking. `amount` is this booking's share of the payment."""
    amount = payment.amount if amount is None else amount
    res = getattr(booking, "reservation", None)
    if booking.status == BookingStatus.EXPIRED:
        # Late payment: re-reserve if still free, otherwise refund automatically (PRD 9.3.4).
        try:
            with transaction.atomic():
                res.is_active = True
                res.save(update_fields=["is_active"])
        except IntegrityError:
            booking.close_reason = "Slot was taken after the hold expired"
            booking.save(update_fields=["close_reason"])
            _refund(booking, amount, "Hold expired and slot was taken", [payment])
            notify(booking.customer, "booking_closed", ref=booking.reference, reason="hold expired",
                   amount=amount, **notify_target(booking, booking.customer))
            return
    elif booking.status != BookingStatus.HELD:
        _refund(booking, amount, f"Payment received while booking was {booking.status}", [payment])
        return

    res.kind = SlotReservation.Kind.BOOKING
    res.expires_at = None
    res.save(update_fields=["kind", "expires_at", "is_active"])

    now = timezone.now()
    booking.hold_expires_at = None
    booking.artist_deadline = min(now + timedelta(hours=get_policy("artist_response_hours")), booking.start_at)
    v_hours = 72 if booking.is_out_of_state else get_policy("verification_hours")
    booking.verification_deadline = min(now + timedelta(hours=v_hours), booking.start_at)
    label = "Full amount paid" if payment.kind == Payment.Kind.FULL else "Advance paid"
    transition(booking, BookingStatus.PENDING, payment.payer, label, amount=amount)

    customer = booking.customer
    repeat = Booking.objects.filter(
        customer=customer, status__in=[BookingStatus.COMPLETED, BookingStatus.PAID_OUT]
    ).exists()
    from_request = booking.quote.event_request_id is not None
    ev = EventVerification.objects.create(
        booking=booking, fast_track=repeat or from_request, customer_kyc_ok=customer.is_verified_customer,
    )
    if from_request:
        # Out-of-state requests are verified before the quote is issued (PRD 5.6).
        ev.organiser_call_done = ev.venue_confirmed = ev.reference_checked = True
        ev.travel_confirmed = ev.local_contact_confirmed = True
        ev.save()
        if customer.is_verified_customer:
            approve_event(booking.pk, None, "Verified through out-of-state request", _locked=booking)

    notify(booking.artist.user, "booking_request_artist", ref=booking.reference, date=_fmt(booking.start_at),
           deadline=_fmt(booking.artist_deadline), **notify_target(booking, booking.artist.user))
    # The payment covered the whole order, so customers land on the order when there is one.
    notify(customer, "booking_pending_customer", ref=booking.reference, artist=booking.artist.stage_name,
           sms=False, **notify_target(booking, customer, order=True))


def _refund(booking: Booking, amount: Decimal, reason: str, payments=None):
    """Create refund records against paid payments; the gateway call happens after commit."""
    amount = pricing.rupees(amount)
    if amount <= 0:
        return
    owned = Q(booking=booking) | Q(order_id=booking.order_id) if booking.order_id else Q(booking=booking)
    sources = payments or list(Payment.objects.filter(owned).filter(
        status=Payment.Status.PAID, kind__in=[Payment.Kind.ADVANCE, Payment.Kind.BALANCE, Payment.Kind.FULL]
    ).order_by("-created_at"))
    remaining = amount
    for src in sources:
        already = src.refunds.exclude(status=Payment.Status.FAILED).aggregate(s=Sum("amount"))["s"] or ZERO
        refundable = src.amount - already
        part = min(refundable, remaining)
        if part <= 0:
            continue
        refund = Payment.objects.create(
            booking=booking, payer=booking.customer, kind=Payment.Kind.REFUND, amount=part,
            provider=src.provider, refund_of=src, status=Payment.Status.PENDING, reason=reason[:255],
        )
        transaction.on_commit(lambda pk=refund.pk: _queue_refund(pk))
        remaining -= part
        if remaining <= 0:
            break
    booking.amount_refunded += amount - remaining
    booking.save(update_fields=["amount_refunded", "updated_at"])


def _queue_refund(refund_id):
    from apps.payments.tasks import process_refund

    try:
        process_refund.delay(str(refund_id))
    except Exception:
        logger.warning("Celery unavailable, processing refund inline")
        process_refund(str(refund_id))


# --------------------------------------------------------------------------- pending -> confirmed

def _maybe_confirm(booking: Booking):
    if booking.status != BookingStatus.PENDING:
        return
    if booking.verification_status != VerificationStatus.APPROVED or booking.artist_response != ArtistResponse.ACCEPTED:
        return
    now = timezone.now()
    booking.confirmed_at = now
    if booking.is_out_of_state:
        due = booking.start_at - timedelta(days=get_policy("out_of_state_full_payment_days"))
    else:
        due = booking.start_at - timedelta(hours=get_policy("balance_due_hours"))
    due = max(due, now + timedelta(hours=12))
    booking.balance_due_at = min(due, booking.start_at - timedelta(hours=6))
    transition(booking, BookingStatus.CONFIRMED, reason="Event verified and artist accepted")
    if booking.amount_paid - booking.amount_refunded >= booking.total:
        transition(booking, BookingStatus.FULLY_PAID, reason="Paid in full")
    for user in (booking.customer, booking.artist.user):
        notify(user, "booking_confirmed", ref=booking.reference, artist=booking.artist.stage_name,
               date=_fmt(booking.start_at), **notify_target(booking, user))


def _close_pending(booking: Booking, reason: str, actor=None):
    transition(booking, BookingStatus.CLOSED, actor, reason)
    booking.close_reason = reason[:255]
    booking.save(update_fields=["close_reason"])
    _release_slot(booking)
    refundable = booking.amount_paid - booking.amount_refunded
    _refund(booking, refundable, reason)
    notify(booking.customer, "booking_closed", ref=booking.reference, reason=reason, amount=refundable,
           **notify_target(booking, booking.customer))


@transaction.atomic
def artist_respond(booking_id, artist_user: User, accept: bool, reason: str = "") -> Booking:
    booking = _lock_booking(booking_id)
    if booking.artist.user_id != artist_user.pk:
        raise NotAllowed("This request is for another artist.")
    if booking.status != BookingStatus.PENDING or booking.artist_response != ArtistResponse.PENDING:
        raise InvalidTransition("This request can no longer be answered.")
    if accept:
        if not booking.artist.deposit_ok():
            raise DomainError("Please pay your security deposit before accepting bookings.", code="DEPOSIT_REQUIRED")
        booking.artist_response = ArtistResponse.ACCEPTED
        booking.save(update_fields=["artist_response", "updated_at"])
        BookingEvent.objects.create(booking=booking, from_status=booking.status, to_status=booking.status,
                                    actor=artist_user, actor_role="artist", reason="Artist accepted")
        _maybe_confirm(booking)
    else:
        booking.artist_response = ArtistResponse.DECLINED
        booking.save(update_fields=["artist_response", "updated_at"])
        _close_pending(booking, f"Artist declined{': ' + reason if reason else ''}", artist_user)
    recalculate_reliability(booking.artist_id)
    return booking


def approve_event(booking_id, admin: User | None, notes: str = "", *, _locked: Booking | None = None) -> Booking:
    with transaction.atomic():
        booking = _locked or _lock_booking(booking_id)
        ev = booking.event_verification
        if not booking.customer.is_verified_customer:
            raise DomainError("Approve the customer's KYC first.", code="CUSTOMER_NOT_VERIFIED")
        ev.customer_kyc_ok = True
        missing = ev.missing_checks()
        if missing:
            raise DomainError("Complete the verification checklist first.", code="CHECKLIST_INCOMPLETE",
                              details={"missing": missing})
        if booking.status != BookingStatus.PENDING:
            raise InvalidTransition("Only pending bookings can be verified.")
        ev.status = VerificationStatus.APPROVED
        ev.reviewer = admin
        ev.notes = notes or ev.notes
        ev.decided_at = timezone.now()
        ev.save()
        booking.verification_status = VerificationStatus.APPROVED
        booking.save(update_fields=["verification_status", "updated_at"])
        BookingEvent.objects.create(booking=booking, from_status=booking.status, to_status=booking.status,
                                    actor=admin, actor_role=_role(admin), reason="Event verified")
        _maybe_confirm(booking)
        return booking


@transaction.atomic
def reject_event(booking_id, admin: User, notes: str) -> Booking:
    booking = _lock_booking(booking_id)
    if booking.status != BookingStatus.PENDING:
        raise InvalidTransition("Only pending bookings can be rejected.")
    ev = booking.event_verification
    ev.status = VerificationStatus.REJECTED
    ev.reviewer, ev.notes, ev.decided_at = admin, notes, timezone.now()
    ev.save()
    booking.verification_status = VerificationStatus.REJECTED
    booking.save(update_fields=["verification_status", "updated_at"])
    _close_pending(booking, "Event could not be verified", admin)
    return booking


# --------------------------------------------------------------------------- cancellations

def cancellation_preview(booking: Booking, by: str) -> dict:
    now = timezone.now()
    hours_left = (booking.start_at - now).total_seconds() / 3600
    paid = booking.amount_paid - booking.amount_refunded
    if by == "customer":
        if booking.status == BookingStatus.HELD:
            return {"fee": ZERO, "refund": ZERO, "free": True}
        free = hours_left >= get_policy("free_cancel_hours")
        fee = ZERO if free else min(booking.advance_amount, paid)
        return {"fee": fee, "refund": paid - fee, "free": free, "hours_left": round(hours_left, 1)}
    # artist
    if booking.status == BookingStatus.PENDING or hours_left >= 72:
        reason, pct = None, ZERO
    elif hours_left >= 24:
        reason, pct = Penalty.Reason.LATE_CANCEL_72H, get_policy("artist_penalty_72h_percent")
    else:
        reason, pct = Penalty.Reason.LATE_CANCEL_24H, get_policy("artist_penalty_24h_percent")
    penalty = min(pricing.rupees(booking.package_price * pct / 100), get_policy("artist_penalty_cap"))
    return {"penalty": penalty, "penalty_reason": reason, "customer_refund": paid, "hours_left": round(hours_left, 1)}


@transaction.atomic
def customer_cancel(booking_id, customer: User, reason: str = "") -> Booking:
    booking = _lock_booking(booking_id)
    if booking.customer_id != customer.pk:
        raise NotAllowed("Only the customer can cancel this booking.")
    _customer_cancel(booking, customer, reason)
    return booking


def _customer_cancel(booking: Booking, actor, reason: str, *, forced_fee: bool = False):
    was_hold = booking.status == BookingStatus.HELD
    preview = cancellation_preview(booking, "customer")
    fee = min(booking.advance_amount, booking.amount_paid - booking.amount_refunded) if forced_fee else preview["fee"]
    refund = booking.amount_paid - booking.amount_refunded - fee
    share = ZERO
    transition(booking, BookingStatus.CANCELLED_BY_CUSTOMER, actor, reason or "Cancelled by customer",
               fee=fee, refund=refund)
    booking.cancelled_at = timezone.now()
    booking.cancellation_reason = (reason or "")[:255]
    booking.cancellation_fee = fee
    booking.save(update_fields=["cancelled_at", "cancellation_reason", "cancellation_fee"])
    _release_slot(booking)
    _refund(booking, refund, "Customer cancellation")
    if fee > 0:
        share = pricing.rupees(fee * get_policy("late_cancel_artist_share_percent") / 100)
        if share > 0:
            Payout.objects.create(booking=booking, artist=booking.artist, gross=share, net=share,
                                  notes="Share of customer's late-cancellation fee")
    if not was_hold:
        detail = f"You will receive ₹{share} as a cancellation fee." if fee > 0 else "No fee applies."
        notify(booking.artist.user, "cancelled_by_customer", ref=booking.reference, detail=detail,
               **notify_target(booking, booking.artist.user))


@transaction.atomic
def artist_cancel(booking_id, artist_user: User, reason: str) -> Booking:
    booking = _lock_booking(booking_id)
    if booking.artist.user_id != artist_user.pk:
        raise NotAllowed("This booking belongs to another artist.")
    if booking.status == BookingStatus.PENDING:
        if booking.artist_response != ArtistResponse.ACCEPTED:
            raise InvalidTransition("Decline the request instead.")
        _close_pending(booking, "Artist withdrew before confirmation", artist_user)
        return booking
    preview = cancellation_preview(booking, "artist")
    transition(booking, BookingStatus.CANCELLED_BY_ARTIST, artist_user, reason or "Cancelled by artist")
    booking.cancelled_at = timezone.now()
    booking.cancellation_reason = (reason or "")[:255]
    booking.save(update_fields=["cancelled_at", "cancellation_reason"])
    _release_slot(booking)
    refund = booking.amount_paid - booking.amount_refunded
    _refund(booking, refund, "Artist cancelled")
    if preview["penalty_reason"]:
        apply_penalty(booking, preview["penalty_reason"], preview["penalty"])
    notify(booking.customer, "cancelled_by_artist", ref=booking.reference, artist=booking.artist.stage_name,
           amount=refund, **notify_target(booking, booking.customer))
    recalculate_reliability(booking.artist_id)
    return booking


def apply_penalty(booking: Booking, reason: str, amount: Decimal) -> Penalty | None:
    artist = ArtistProfile.objects.select_for_update().get(pk=booking.artist_id)
    amount = pricing.rupees(amount)
    from_deposit = min(artist.deposit_balance, amount)
    penalty = Penalty.objects.create(artist=artist, booking=booking, reason=reason, amount=amount,
                                     from_deposit=from_deposit, outstanding=amount - from_deposit)
    if from_deposit > 0:
        artist.deposit_balance -= from_deposit
        artist.save(update_fields=["deposit_balance"])
        DepositLedger.objects.create(artist=artist, entry=DepositLedger.Entry.PENALTY, amount=-from_deposit,
                                     balance_after=artist.deposit_balance, reference=booking.reference)
    Strike.objects.create(artist=artist, booking=booking, reason=penalty.get_reason_display(),
                          expires_at=timezone.now() + timedelta(days=365))
    if Strike.active_count(artist) >= get_policy("strike_limit"):
        User.objects.filter(pk=artist.user_id).update(
            is_suspended=True, suspension_reason="Strike limit reached; pending admin review")
    notify(artist.user, "penalty", ref=booking.reference, amount=amount, reason=penalty.get_reason_display(),
           **earnings_target(booking))
    return penalty


# --------------------------------------------------------------------------- event day

@transaction.atomic
def check_in(booking_id, artist_user: User, lat, lng) -> Booking:
    booking = _lock_booking(booking_id)
    if booking.artist.user_id != artist_user.pk:
        raise NotAllowed("This booking belongs to another artist.")
    if booking.status not in (BookingStatus.CONFIRMED, BookingStatus.FULLY_PAID):
        raise InvalidTransition("Check-in is only possible for confirmed bookings.")
    now = timezone.now()
    opens = booking.start_at - timedelta(hours=get_policy("checkin_window_hours"))
    if now < opens or now > booking.end_at:
        raise DomainError(f"Check-in opens at {_fmt(opens)}.", code="CHECKIN_WINDOW")
    distance_m = int(haversine_km(lat, lng, booking.venue_lat, booking.venue_lng) * 1000)
    if distance_m > get_policy("checkin_radius_m"):
        raise DomainError(f"You are {distance_m} m from the venue. Check in when you arrive.", code="TOO_FAR",
                          details={"distance_m": distance_m})
    CheckIn.objects.create(booking=booking, lat=lat, lng=lng, distance_m=distance_m)
    booking.checked_in_at = now
    transition(booking, BookingStatus.IN_PROGRESS, artist_user, "Artist checked in at venue", distance_m=distance_m)
    return booking


@transaction.atomic
def confirm_completion(booking_id, customer: User) -> Booking:
    booking = _lock_booking(booking_id)
    if booking.customer_id != customer.pk:
        raise NotAllowed("Only the customer can confirm completion.")
    if timezone.now() < booking.start_at:
        raise DomainError("You can confirm after the event has started.", code="TOO_EARLY")
    _complete(booking, customer, "Customer confirmed the event went well")
    return booking


def _complete(booking: Booking, actor, reason: str):
    booking.completed_at = timezone.now()
    transition(booking, BookingStatus.COMPLETED, actor, reason)
    artist = ArtistProfile.objects.select_for_update().get(pk=booking.artist_id)
    artist.completed_bookings += 1
    artist.save(update_fields=["completed_bookings"])
    notify(booking.customer, "completed", ref=booking.reference, sms=False, **notify_target(booking, booking.customer))
    recalculate_reliability(booking.artist_id)


@transaction.atomic
def report_no_show(booking_id, customer: User, details: str) -> Booking:
    booking = _lock_booking(booking_id)
    if booking.customer_id != customer.pk:
        raise NotAllowed("Only the customer can report a no-show.")
    if booking.checked_in_at:
        raise DomainError("The artist checked in at the venue. Raise a dispute instead.", code="CHECKED_IN")
    if timezone.now() < booking.start_at:
        raise DomainError("You can report a no-show after the start time.", code="TOO_EARLY")
    transition(booking, BookingStatus.NO_SHOW_REPORTED, customer, details[:255] or "Customer reported no-show")
    return booking


@transaction.atomic
def resolve_no_show(booking_id, admin: User, confirmed: bool, notes: str = "") -> Booking:
    booking = _lock_booking(booking_id)
    if booking.status != BookingStatus.NO_SHOW_REPORTED:
        raise InvalidTransition("No no-show report is open for this booking.")
    if confirmed:
        transition(booking, BookingStatus.NO_SHOW_CONFIRMED, admin, notes or "No-show confirmed by admin")
        _release_slot(booking)
        _refund(booking, booking.amount_paid - booking.amount_refunded, "Artist no-show")
        pct = get_policy("artist_penalty_no_show_percent")
        amount = min(pricing.rupees(booking.package_price * pct / 100), get_policy("artist_penalty_cap"))
        apply_penalty(booking, Penalty.Reason.NO_SHOW, amount)
        recalculate_reliability(booking.artist_id)
    else:
        _complete(booking, admin, notes or "Admin found the artist attended")
    return booking


@transaction.atomic
def raise_dispute(booking_id, user: User, reason: str, evidence_links=None) -> Dispute:
    booking = _lock_booking(booking_id)
    if user.pk not in (booking.customer_id, booking.artist.user_id):
        raise NotAllowed("You are not part of this booking.")
    if booking.status not in (BookingStatus.IN_PROGRESS, BookingStatus.COMPLETED):
        raise InvalidTransition("Disputes can be raised during or after the event, before payout.")
    if hasattr(booking, "payout"):
        raise InvalidTransition("The payout has already been created for this booking. Please contact support.")
    transition(booking, BookingStatus.DISPUTED, user, "Dispute raised")
    return Dispute.objects.create(booking=booking, raised_by=user, reason=reason, evidence_links=evidence_links or [])


@transaction.atomic
def resolve_dispute(dispute_id, admin: User, resolution: str, refund_amount: Decimal = ZERO,
                    penalise_artist: bool = False, notes: str = "") -> Dispute:
    dispute = Dispute.objects.select_related("booking").get(pk=dispute_id)
    booking = _lock_booking(dispute.booking_id)
    if dispute.status != Dispute.Status.OPEN:
        raise InvalidTransition("This dispute is already resolved.")
    paid = booking.amount_paid - booking.amount_refunded
    if resolution == Dispute.Resolution.FULL_REFUND:
        refund_amount = paid
    elif resolution == Dispute.Resolution.RELEASE_PAYOUT:
        refund_amount = ZERO
    refund_amount = min(pricing.rupees(refund_amount), paid)
    _refund(booking, refund_amount, f"Dispute resolution: {resolution}")
    if penalise_artist:
        pct = get_policy("artist_penalty_72h_percent")
        apply_penalty(booking, Penalty.Reason.LATE_CANCEL_72H, pricing.rupees(booking.package_price * pct / 100))
    dispute.status = Dispute.Status.RESOLVED
    dispute.resolution, dispute.refund_amount, dispute.apply_penalty = resolution, refund_amount, penalise_artist
    dispute.resolution_notes, dispute.resolved_by, dispute.resolved_at = notes, admin, timezone.now()
    dispute.save()
    transition(booking, BookingStatus.RESOLVED, admin, f"Dispute resolved: {resolution}")
    return dispute


# --------------------------------------------------------------------------- payouts

def payout_for(booking: Booking) -> Payout | None:
    """Create the artist payout for a completed or resolved booking. Caller holds the booking lock."""
    if Payout.objects.filter(booking=booking).exists():
        return None
    gross = booking.package_price + booking.travel_charge + booking.stay_charge
    customer_refunds = booking.amount_refunded
    gross = max(ZERO, gross - customer_refunds)
    commission = pricing.rupees(min(gross, booking.package_price) * get_policy("commission_percent") / 100)
    net = gross - commission
    artist = ArtistProfile.objects.select_for_update().get(pk=booking.artist_id)
    deducted = ZERO
    for penalty in artist.penalties.filter(status=Penalty.Status.APPLIED, outstanding__gt=0).order_by("created_at"):
        take = min(penalty.outstanding, net - deducted)
        if take <= 0:
            break
        penalty.outstanding -= take
        penalty.save(update_fields=["outstanding"])
        deducted += take
    return Payout.objects.create(booking=booking, artist=artist, gross=gross, commission=commission,
                                 penalty_deducted=deducted, net=net - deducted)


@transaction.atomic
def mark_payout_paid(payout_id, admin: User, provider_ref: str = "") -> Payout:
    payout = Payout.objects.select_for_update().get(pk=payout_id)
    if payout.status == Payout.Status.PAID:
        return payout
    payout.status, payout.paid_at, payout.provider_ref = Payout.Status.PAID, timezone.now(), provider_ref
    payout.save()
    if payout.booking_id:
        booking = _lock_booking(payout.booking_id)
        if booking.status in (BookingStatus.COMPLETED, BookingStatus.RESOLVED):
            transition(booking, BookingStatus.PAID_OUT, admin, "Payout released", amount=payout.net)
        notify(payout.artist.user, "payout", ref=booking.reference, amount=payout.net, **earnings_target(booking))
    return payout


# --------------------------------------------------------------------------- blocks, reviews

@transaction.atomic
def add_block(artist_user: User, start, end, note: str = "") -> SlotReservation:
    artist = _lock_artist(artist_user.artist_profile.pk)
    if end <= start:
        raise DomainError("End must be after start.", code="INVALID_TIME")
    _expire_stale_holds(artist.pk)
    try:
        with transaction.atomic():
            return SlotReservation.objects.create(artist=artist, kind=SlotReservation.Kind.BLOCK,
                                                  time_range=DateTimeTZRange(start, end, "[)"), note=note[:120])
    except IntegrityError:
        raise SlotUnavailable("You already have a booking or block in that time.")


def submit_review(booking: Booking, author: User, rating: int, text: str = "", punctuality=None, conduct=None) -> Review:
    if author.pk != booking.customer_id:
        raise NotAllowed("Only the customer can review this booking.")
    if booking.status not in (BookingStatus.COMPLETED, BookingStatus.PAID_OUT, BookingStatus.RESOLVED):
        raise InvalidTransition("You can review after the event is completed.")
    if Review.objects.filter(booking=booking, author=author).exists():
        raise DomainError("You have already reviewed this booking.", code="ALREADY_REVIEWED")
    review = Review.objects.create(booking=booking, author=author, artist=booking.artist, rating=rating, text=text,
                                   punctuality=punctuality, conduct=conduct)
    with transaction.atomic():
        artist = ArtistProfile.objects.select_for_update().get(pk=booking.artist_id)
        stats = artist.reviews.filter(is_hidden=False)
        artist.rating_count = stats.count()
        total = sum(r.rating for r in stats)
        artist.rating_avg = Decimal(total) / artist.rating_count if artist.rating_count else ZERO
        artist.save(update_fields=["rating_count", "rating_avg"])
    recalculate_reliability(booking.artist_id)
    return review


# --------------------------------------------------------------------------- reliability

def recalculate_reliability(artist_id) -> Decimal:
    """0-100 score (PRD 8)."""
    year_ago = timezone.now() - timedelta(days=365)
    bookings = Booking.objects.filter(artist_id=artist_id, created_at__gte=year_ago)
    requests_ = bookings.exclude(status__in=[BookingStatus.HELD, BookingStatus.EXPIRED]).exclude(
        artist_response=ArtistResponse.PENDING)
    answered = requests_.exclude(artist_response=ArtistResponse.EXPIRED).count()
    total_requests = requests_.count()
    accepted = bookings.filter(artist_response=ArtistResponse.ACCEPTED)
    completed = accepted.filter(status__in=[BookingStatus.COMPLETED, BookingStatus.PAID_OUT, BookingStatus.RESOLVED]).count()
    finished = accepted.exclude(status__in=[BookingStatus.PENDING, BookingStatus.CONFIRMED,
                                            BookingStatus.FULLY_PAID, BookingStatus.IN_PROGRESS]).count()
    penalties = Penalty.objects.filter(artist_id=artist_id, created_at__gte=year_ago, status=Penalty.Status.APPLIED)
    no_shows = penalties.filter(reason=Penalty.Reason.NO_SHOW).count()
    late = penalties.exclude(reason=Penalty.Reason.NO_SHOW).count()
    artist = ArtistProfile.objects.get(pk=artist_id)

    response_rate = answered / total_requests if total_requests else 1.0
    completion_rate = completed / finished if finished else 1.0
    rating = float(artist.rating_avg) / 5 if artist.rating_count else 0.8
    score = 100 * (0.4 * completion_rate + 0.3 * response_rate + 0.3 * rating) - 8 * late - 20 * no_shows
    score = Decimal(str(round(max(0.0, min(100.0, score)), 1)))
    ArtistProfile.objects.filter(pk=artist_id).update(reliability_score=score)
    return score


# --------------------------------------------------------------------------- out-of-state

@transaction.atomic
def issue_event_request_quote(request_id, admin: User) -> Quote:
    er = EventRequest.objects.select_for_update().get(pk=request_id)
    if not (er.quoted_artist and er.quoted_package and er.venue_lat is not None and er.venue_lng is not None):
        raise DomainError("Set the artist, package and venue location before issuing a quote.", code="INCOMPLETE")
    if er.status not in (EventRequest.Status.REQUESTED, EventRequest.Status.UNDER_VERIFICATION):
        raise InvalidTransition("This request is not open.")
    er.status = EventRequest.Status.UNDER_VERIFICATION
    er.reviewer = admin
    er.save()
    quote = create_quote(
        er.customer, er.quoted_artist, er.quoted_package, event_type=er.event_type, start_at=er.start_at,
        venue_name=er.venue_name, venue_address=f"{er.venue_address}, {er.venue_city}, {er.venue_state_name}",
        venue_state=State.OTHER, venue_lat=er.venue_lat, venue_lng=er.venue_lng, event_request=er,
        travel_override=er.quoted_travel_charge, stay_override=er.quoted_stay_charge,
    )
    er.status = EventRequest.Status.QUOTED
    er.save(update_fields=["status"])
    return quote
