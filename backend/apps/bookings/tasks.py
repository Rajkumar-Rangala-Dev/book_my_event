"""Scheduled jobs (PRD 9.4). Each job processes bookings one at a time with the normal locks."""
import logging
from datetime import timedelta

from celery import shared_task
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import VerificationStatus
from apps.notifications.services import notify
from apps.policies.models import get_policy

from . import services
from .models import ArtistResponse, Booking, BookingStatus, Dispute, SlotReservation

logger = logging.getLogger(__name__)


def _each(qs, fn, label):
    done = 0
    for booking_id in list(qs.values_list("pk", flat=True)[:500]):
        try:
            fn(booking_id)
            done += 1
        except Exception:
            logger.exception("%s failed for booking %s", label, booking_id)
    return done


@shared_task
def expire_holds():
    now = timezone.now()
    artist_ids = set(SlotReservation.objects.filter(
        kind=SlotReservation.Kind.HOLD, is_active=True, expires_at__lte=now).values_list("artist_id", flat=True))
    for artist_id in artist_ids:
        with transaction.atomic():
            services._lock_artist(artist_id)
            services._expire_stale_holds(artist_id)
    return len(artist_ids)


@shared_task
def expire_pending():
    now = timezone.now()

    def artist_timeout(booking_id):
        with transaction.atomic():
            b = services._lock_booking(booking_id)
            if b.status == BookingStatus.PENDING and b.artist_response == ArtistResponse.PENDING:
                b.artist_response = ArtistResponse.EXPIRED
                b.save(update_fields=["artist_response"])
                services._close_pending(b, "Artist did not respond in time")
        services.recalculate_reliability(b.artist_id)

    def verification_timeout(booking_id):
        with transaction.atomic():
            b = services._lock_booking(booking_id)
            if b.status == BookingStatus.PENDING and b.verification_status == VerificationStatus.PENDING:
                services._close_pending(b, "Event verification could not be completed in time")

    n = _each(Booking.objects.filter(status=BookingStatus.PENDING, artist_response=ArtistResponse.PENDING,
                                     artist_deadline__lt=now), artist_timeout, "artist timeout")
    # Verification delays are our fault: only close when the event is too close to wait any longer.
    cutoff = now + timedelta(hours=get_policy("balance_due_hours"))
    overdue = Booking.objects.filter(status=BookingStatus.PENDING, verification_status=VerificationStatus.PENDING,
                                     verification_deadline__lt=now)
    for ref in overdue.values_list("reference", flat=True)[:50]:
        logger.warning("Verification overdue for %s", ref)
    n += _each(overdue.filter(start_at__lt=cutoff), verification_timeout, "verification timeout")
    return n


@shared_task
def enforce_balance_deadline():
    now = timezone.now()

    def late(booking_id):
        with transaction.atomic():
            b = services._lock_booking(booking_id)
            if b.status == BookingStatus.CONFIRMED and b.balance_amount > 0 and b.balance_due_at < now:
                services._customer_cancel(b, None, "Balance not paid by the deadline", forced_fee=True)
                notify(b.customer, "cancelled_by_customer", ref=b.reference,
                       detail="The balance was not paid in time, so the advance is kept as a cancellation fee.",
                       **services.notify_target(b, b.customer))

    def remind(booking_id):
        b = Booking.objects.select_related("artist", "customer").get(pk=booking_id)
        if "balance" in b.reminders_sent:
            return
        notify(b.customer, "balance_due", ref=b.reference, amount=b.balance_amount,
               deadline=services._fmt(b.balance_due_at), **services.notify_target(b, b.customer))
        b.reminders_sent = [*b.reminders_sent, "balance"]
        b.save(update_fields=["reminders_sent"])

    confirmed = Booking.objects.filter(status=BookingStatus.CONFIRMED, balance_amount__gt=0)
    _each(confirmed.filter(balance_due_at__lte=now + timedelta(hours=24), balance_due_at__gte=now), remind, "remind")
    return _each(confirmed.filter(balance_due_at__lt=now), late, "balance deadline")


REMINDERS = [("7d", timedelta(days=7)), ("72h", timedelta(hours=72)), ("24h", timedelta(hours=24)), ("2h", timedelta(hours=2))]


@shared_task
def send_event_reminders():
    now = timezone.now()
    sent = 0
    active = Booking.objects.filter(status__in=[BookingStatus.CONFIRMED, BookingStatus.FULLY_PAID],
                                    start_at__gt=now, start_at__lte=now + timedelta(days=7))
    for b in active.select_related("artist__user", "customer"):
        due = [key for key, delta in REMINDERS if b.start_at - now <= delta and key not in b.reminders_sent]
        if not due:
            continue
        for user in (b.customer, b.artist.user):
            notify(user, "reminder", ref=b.reference, artist=b.artist.stage_name, date=services._fmt(b.start_at),
                   venue=b.venue_name, **services.notify_target(b, user))
        b.reminders_sent = [*b.reminders_sent, *due]
        b.save(update_fields=["reminders_sent"])
        sent += 1
    return sent


@shared_task
def no_checkin_alerts():
    now = timezone.now()
    late = Booking.objects.filter(status__in=[BookingStatus.CONFIRMED, BookingStatus.FULLY_PAID],
                                  start_at__lte=now, start_at__gt=now - timedelta(hours=2), checked_in_at__isnull=True)
    count = 0
    for b in late.select_related("artist__user", "customer"):
        if "nocheckin" in b.reminders_sent:
            continue
        for user in (b.customer, b.artist.user):
            notify(user, "no_checkin", ref=b.reference, artist=b.artist.stage_name,
                   **services.notify_target(b, user))
        logger.warning("No check-in for %s", b.reference)
        b.reminders_sent = [*b.reminders_sent, "nocheckin"]
        b.save(update_fields=["reminders_sent"])
        count += 1
    return count


@shared_task
def auto_complete():
    cutoff = timezone.now() - timedelta(hours=get_policy("auto_complete_hours"))

    def complete(booking_id):
        with transaction.atomic():
            b = services._lock_booking(booking_id)
            if b.status in (BookingStatus.IN_PROGRESS, BookingStatus.FULLY_PAID) and b.end_at < cutoff:
                services._complete(b, None, "Auto-completed: no issue reported")

    return _each(Booking.objects.filter(status__in=[BookingStatus.IN_PROGRESS, BookingStatus.FULLY_PAID],
                                        end_at__lt=cutoff), complete, "auto complete")


@shared_task
def create_payouts():
    cutoff = timezone.now() - timedelta(hours=get_policy("payout_delay_hours"))

    def make(booking_id):
        with transaction.atomic():
            b = services._lock_booking(booking_id)
            if b.disputes.filter(status=Dispute.Status.OPEN).exists():
                return
            services.payout_for(b)

    qs = Booking.objects.filter(status__in=[BookingStatus.COMPLETED, BookingStatus.RESOLVED], updated_at__lt=cutoff,
                                payout__isnull=True)
    return _each(qs, make, "payout")
