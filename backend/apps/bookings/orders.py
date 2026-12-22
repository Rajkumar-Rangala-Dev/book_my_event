"""Multi-artist orders: a singer plus add-on musicians for one event, paid with one payment.

Rules:
- Every artist keeps an independent Booking: own time hold, own acceptance, own verification, own cancellation.
- Holding is all-or-nothing: if any artist is no longer free, no artist in the order is held.
- One payment covers the order. Each booking's share is its advance (plan "advance") or its total (plan "full").
- If one artist declines or cannot be verified, only that artist's share is refunded; the rest continue.
"""
from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.artists.models import ArtistProfile, Package
from apps.core.exceptions import DomainError, NotAllowed, SlotUnavailable
from apps.core.models import District
from apps.payments.models import Payment

from . import services
from .models import Booking, BookingStatus, Order, Quote

MAX_ITEMS = 8
ZERO = Decimal("0")


def quote_order(customer: User, items: list[dict], *, event_type: str, start_at, venue_name: str, venue_address: str,
                venue_district: District, venue_lat, venue_lng) -> list[dict]:
    """Price each artist for the same event. Returns one result per item: a quote or a friendly error."""
    if not items:
        raise DomainError("Add at least one artist.", code="EMPTY_ORDER")
    if len(items) > MAX_ITEMS:
        raise DomainError(f"You can book up to {MAX_ITEMS} artists in one order.", code="TOO_MANY_ITEMS")
    slugs = [i["artist"] for i in items]
    if len(set(slugs)) != len(slugs):
        raise DomainError("Each artist can be added only once.", code="DUPLICATE_ARTIST")

    results = []
    for item in items:
        artist = ArtistProfile.objects.select_related("base_district", "user").filter(slug=item["artist"]).first()
        package = Package.objects.filter(pk=item["package"], artist=artist).first() if artist else None
        result = {"artist": item["artist"], "package": item["package"]}
        if not artist or not package:
            result["error"] = {"code": "ARTIST_UNAVAILABLE", "message": "This artist or package is no longer available."}
        else:
            try:
                result["quote"] = services.create_quote(
                    customer, artist, package, event_type=event_type, start_at=start_at, venue_name=venue_name,
                    venue_address=venue_address, venue_state=venue_district.state, venue_district=venue_district,
                    venue_lat=venue_lat, venue_lng=venue_lng,
                )
            except DomainError as exc:
                result["error"] = {"code": exc.code, "message": exc.message}
        results.append(result)
    return results


def totals(quotes) -> dict:
    total = sum((q.total for q in quotes), ZERO)
    advance = sum((q.advance_amount for q in quotes), ZERO)
    return {"total": total, "advance": advance, "balance": total - advance}


def _share(booking: Booking, plan: str) -> Decimal:
    return booking.total if plan == Order.Plan.FULL else booking.advance_amount


@transaction.atomic
def create_order(customer: User, quote_ids: list, plan: str, *, local_contact_name: str, local_contact_phone: str,
                 notes: str = "", audience_size: int | None = None) -> tuple[Order, Payment]:
    if plan not in Order.Plan.values:
        raise DomainError("Choose whether to pay the advance or the full amount.", code="INVALID_PLAN")
    quotes = list(Quote.objects.select_related("artist", "package").filter(pk__in=quote_ids, customer=customer))
    if len(quotes) != len(set(quote_ids)) or not quotes:
        raise NotAllowed("One or more prices could not be found. Please check availability again.")
    if len(quotes) > MAX_ITEMS:
        raise DomainError(f"You can book up to {MAX_ITEMS} artists in one order.", code="TOO_MANY_ITEMS")
    first = quotes[0]
    if any(q.start_at != first.start_at or q.venue_address != first.venue_address for q in quotes):
        raise DomainError("All artists in one order must be for the same event.", code="MIXED_EVENTS")

    order = Order.objects.create(
        customer=customer, payment_plan=plan, event_type=first.event_type, start_at=first.start_at,
        venue_name=first.venue_name, venue_address=first.venue_address, venue_district=first.venue_district,
    )
    bookings = []
    # Lock artists in a fixed order so two overlapping checkouts can never deadlock each other.
    for quote in sorted(quotes, key=lambda q: q.artist_id):
        try:
            booking = services.create_booking(
                customer, quote, local_contact_name=local_contact_name, local_contact_phone=local_contact_phone,
                notes=notes, audience_size=audience_size,
            )
        except SlotUnavailable:
            # Raising rolls back every hold made so far in this order (all-or-nothing).
            raise SlotUnavailable(
                f"{quote.artist.stage_name} was just booked by someone else for this time. "
                "Remove them or pick another time, then try again.",
                details={"artist": quote.artist.slug},
            )
        booking.order = order
        booking.save(update_fields=["order"])
        bookings.append(booking)
    payment = _create_order_payment(order, customer, bookings)
    return order, payment


def _create_order_payment(order: Order, payer: User, bookings: list[Booking]) -> Payment:
    from apps.payments.gateways import get_gateway

    kind = Payment.Kind.FULL if order.payment_plan == Order.Plan.FULL else Payment.Kind.ADVANCE
    amount = sum((_share(b, order.payment_plan) for b in bookings), ZERO)
    gateway = get_gateway()
    gw_order = gateway.create_order(amount, receipt=f"{order.reference}-{kind}", notes={"order": order.reference, "kind": kind},
                                    customer=payer)
    return Payment.objects.create(
        order=order, payer=payer, kind=kind, amount=amount, provider=gateway.name, provider_order_id=gw_order.order_id,
        raw=gw_order.client_data(),
    )


@transaction.atomic
def start_order_payment(order_id, payer: User) -> Payment:
    """Return the open payment for an order's holds, or create a new one if the old one was abandoned."""
    order = Order.objects.select_for_update().get(pk=order_id)
    if order.customer_id != payer.pk:
        raise NotAllowed("Only the customer can pay for this order.")
    held = list(order.bookings.filter(status=BookingStatus.HELD))
    if not held:
        raise DomainError("Nothing is due for this order right now.", code="NOTHING_DUE")
    if any(b.hold_expires_at < timezone.now() for b in held):
        raise DomainError("The 15-minute hold has expired. Please check availability again.", code="HOLD_EXPIRED")
    amount = sum((_share(b, order.payment_plan) for b in held), ZERO)
    existing = order.payments.filter(status=Payment.Status.CREATED, amount=amount,
                                     kind__in=[Payment.Kind.ADVANCE, Payment.Kind.FULL]).first()
    return existing or _create_order_payment(order, payer, held)


def confirm_order_payment(payment_id, order_id, provider_payment_id: str, raw: dict | None = None) -> Payment:
    """Mark the order payment paid and move each held booking forward with its share. Idempotent."""
    booking_ids = list(Booking.objects.filter(order_id=order_id).values_list("pk", "artist_id"))
    for artist_id in sorted({a for _, a in booking_ids}):
        services._lock_artist(artist_id)
    bookings = list(Booking.objects.select_for_update().select_related("artist__user", "customer", "quote")
                    .filter(pk__in=[b for b, _ in booking_ids]).order_by("pk"))
    payment = Payment.objects.select_for_update().get(pk=payment_id)
    if payment.status == Payment.Status.PAID:
        return payment
    order = Order.objects.get(pk=order_id)
    payment.status = Payment.Status.PAID
    payment.provider_payment_id = provider_payment_id
    payment.raw = {**payment.raw, **(raw or {})}
    payment.save()
    remaining = payment.amount
    for booking in bookings:
        if booking.status not in (BookingStatus.HELD, BookingStatus.EXPIRED) or remaining <= 0:
            continue
        share = min(_share(booking, order.payment_plan), remaining)
        remaining -= share
        booking.amount_paid += share
        booking.save(update_fields=["amount_paid", "updated_at"])
        services._on_advance_paid(booking, payment, share)
    if remaining > 0:
        # Should not happen (holds cancelled before payment); keep the money accounted for.
        last = bookings[-1]
        last.amount_paid += remaining
        last.save(update_fields=["amount_paid", "updated_at"])
        services._refund(last, remaining, "Payment exceeded the bookings still held", [payment])
    return payment


@transaction.atomic
def cancel_order(order_id, customer: User, reason: str = "") -> Order:
    order = Order.objects.get(pk=order_id)
    if order.customer_id != customer.pk:
        raise NotAllowed("Only the customer can cancel this order.")
    cancellable = [BookingStatus.HELD, BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.FULLY_PAID]
    for booking_id in order.bookings.filter(status__in=cancellable).order_by("artist_id").values_list("pk", flat=True):
        services.customer_cancel(booking_id, customer, reason)
    return order
