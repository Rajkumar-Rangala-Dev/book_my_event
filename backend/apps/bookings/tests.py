"""Booking engine tests (PRD 9.3.8). Run against PostgreSQL: python manage.py test"""
import threading
from datetime import timedelta
from decimal import Decimal

from django.core.cache import cache
from django.db import close_old_connections, connection
from django.test import TestCase, TransactionTestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import CustomerVerification, User
from apps.artists.models import AGREEMENT_VERSION, ArtistProfile, Package, Penalty, Strike
from apps.core.exceptions import DomainError, SlotUnavailable
from apps.core.models import District
from apps.payments.models import Payment, Payout

from . import services
from .models import Booking, BookingStatus, SlotReservation  # noqa: F401

HYD = dict(lat=Decimal("17.385000"), lng=Decimal("78.486700"))


class Fixtures:
    def make_world(self):
        cache.clear()  # rate-limit counters (OTP cooldown, throttles) must not leak between tests
        self.district = District.objects.create(name="Hyderabad", state="TS", slug="hyderabad-ts", **HYD)
        self.admin = User.objects.create_superuser("+919000000001", "admin-pass-123")
        artist_user = User.objects.create_user("+919000000010", role="artist", full_name="Grace")
        self.artist = ArtistProfile.objects.create(
            user=artist_user, stage_name="Grace", category="solo_singer", base_city="Hyderabad",
            base_district=self.district, base_lat=HYD["lat"], base_lng=HYD["lng"], languages=["te"],
            event_types=["church_wedding"], verification_status="approved", listing_consent=True,
            agreement_version=AGREEMENT_VERSION, agreement_accepted_at=timezone.now(), buffer_minutes=60,
        )
        self.package = Package.objects.create(artist=self.artist, name="Wedding", duration_minutes=120,
                                              price=Decimal("10000"))
        self.start = (timezone.now() + timedelta(days=10)).replace(minute=0, second=0, microsecond=0)

    def customer(self, n=2, verified=True):
        u = User.objects.create_user(f"+9190000001{n:02d}", full_name=f"Customer {n}")
        if verified:
            v = CustomerVerification.objects.create(user=u, id_type="aadhaar", id_last4="1234", address="x")
            v.approve(self.admin)
        return u

    def quote(self, customer, start=None, lat=None, lng=None):
        return services.create_quote(
            customer, self.artist, self.package, event_type="church_wedding", start_at=start or self.start,
            venue_name="CSI Church", venue_address="Secunderabad", venue_state="TS", venue_district=self.district,
            venue_lat=lat or Decimal("17.440000"), venue_lng=lng or Decimal("78.498000"),
        )

    def book(self, customer, start=None):
        q = self.quote(customer, start)
        return services.create_booking(customer, q, local_contact_name="Ravi", local_contact_phone="9876543210")

    def pay(self, booking):
        p = services.start_payment(booking.pk, booking.customer)
        services.confirm_payment(p.pk, f"pay_{p.pk.hex[:10]}")
        booking.refresh_from_db()
        return p

    def confirm(self, booking):
        self.pay(booking)
        ev = booking.event_verification
        ev.organiser_call_done = ev.venue_confirmed = ev.local_contact_confirmed = True
        ev.save()
        services.approve_event(booking.pk, self.admin)
        services.artist_respond(booking.pk, self.artist.user, True)
        booking.refresh_from_db()
        return booking


class PricingTests(Fixtures, TestCase):
    def setUp(self):
        self.make_world()

    def test_quote_breakdown(self):
        q = self.quote(self.customer())
        self.assertEqual(q.package_price, Decimal("10000"))
        self.assertEqual(q.travel_charge, Decimal("0"))  # within the free radius
        self.assertEqual(q.service_fee, Decimal("500"))
        self.assertEqual(q.total, Decimal("10500"))
        self.assertEqual(q.advance_amount, Decimal("3150"))
        self.assertEqual(q.advance_amount + q.balance_amount, q.total)

    def test_travel_charged_per_km_from_artist_base(self):
        self.artist.per_km_rate = Decimal("10")
        self.artist.save()
        q = self.quote(self.customer(), lat=Decimal("16.506200"), lng=Decimal("80.648000"))  # Vijayawada
        expected = ((q.distance_km - 20) * 2 * 10).quantize(Decimal("1"))
        self.assertEqual(q.travel_charge, expected)
        self.assertGreater(q.travel_charge, 0)

    def test_out_of_state_requires_request(self):
        with self.assertRaises(DomainError) as ctx:
            services.create_quote(self.customer(), self.artist, self.package, event_type="church_wedding",
                                  start_at=self.start, venue_name="x", venue_address="Chennai", venue_state="OT",
                                  venue_lat=Decimal("13.08"), venue_lng=Decimal("80.27"))
        self.assertEqual(ctx.exception.code, "OUT_OF_STATE_REQUEST_ONLY")

    def test_minimum_notice(self):
        with self.assertRaises(DomainError) as ctx:
            self.quote(self.customer(), start=timezone.now() + timedelta(hours=10))
        self.assertEqual(ctx.exception.code, "TOO_SOON")


class LifecycleTests(Fixtures, TestCase):
    def setUp(self):
        self.make_world()

    def test_full_lifecycle(self):
        b = self.book(self.customer())
        self.assertEqual(b.status, BookingStatus.HELD)
        self.pay(b)
        self.assertEqual(b.status, BookingStatus.PENDING)
        self.assertEqual(b.reservation.kind, SlotReservation.Kind.BOOKING)
        b = self.confirm_existing(b)
        self.assertEqual(b.status, BookingStatus.CONFIRMED)
        self.pay(b)
        self.assertEqual(b.status, BookingStatus.FULLY_PAID)
        self.assertEqual(b.amount_paid, b.total)
        # Move the event to now so the artist can check in.
        Booking.objects.filter(pk=b.pk).update(start_at=timezone.now() - timedelta(minutes=5),
                                               end_at=timezone.now() + timedelta(hours=2))
        services.check_in(b.pk, self.artist.user, b.venue_lat, b.venue_lng)
        services.confirm_completion(b.pk, b.customer)
        b.refresh_from_db()
        self.assertEqual(b.status, BookingStatus.COMPLETED)
        payout = services.payout_for(b)
        self.assertEqual(payout.gross, Decimal("10000"))
        self.assertEqual(payout.commission, Decimal("1000"))
        self.assertEqual(payout.net, Decimal("9000"))
        services.mark_payout_paid(payout.pk, self.admin, "UTR123")
        b.refresh_from_db()
        self.assertEqual(b.status, BookingStatus.PAID_OUT)
        self.assertEqual(list(b.events.values_list("to_status", flat=True))[0], BookingStatus.HELD)

    def confirm_existing(self, b):
        ev = b.event_verification
        ev.organiser_call_done = ev.venue_confirmed = ev.local_contact_confirmed = True
        ev.save()
        services.approve_event(b.pk, self.admin)
        services.artist_respond(b.pk, self.artist.user, True)
        b.refresh_from_db()
        return b

    def test_unverified_customer_cannot_be_approved(self):
        b = self.book(self.customer(verified=False))
        self.pay(b)
        with self.assertRaises(DomainError) as ctx:
            services.approve_event(b.pk, self.admin)
        self.assertEqual(ctx.exception.code, "CUSTOMER_NOT_VERIFIED")

    def test_checklist_required(self):
        b = self.book(self.customer())
        self.pay(b)
        with self.assertRaises(DomainError) as ctx:
            services.approve_event(b.pk, self.admin)
        self.assertEqual(ctx.exception.code, "CHECKLIST_INCOMPLETE")

    def test_artist_decline_refunds_advance_and_frees_slot(self):
        b = self.book(self.customer())
        self.pay(b)
        with self.captureOnCommitCallbacks(execute=True):
            services.artist_respond(b.pk, self.artist.user, False, "Travelling")
        b.refresh_from_db()
        self.assertEqual(b.status, BookingStatus.CLOSED)
        self.assertEqual(b.amount_refunded, b.advance_amount)
        self.assertTrue(Payment.objects.filter(booking=b, kind="refund", status="refunded").exists())
        self.assertEqual(self.book(self.customer(3)).status, BookingStatus.HELD)


class DoubleBookingTests(Fixtures, TestCase):
    def setUp(self):
        self.make_world()

    def test_same_slot_rejected(self):
        self.book(self.customer(2))
        with self.assertRaises(SlotUnavailable):
            self.book(self.customer(3))

    def test_quote_then_race_rejected_at_hold(self):
        q1, q2 = self.quote(self.customer(2)), self.quote(self.customer(3))
        services.create_booking(q1.customer, q1, local_contact_name="a", local_contact_phone="9876543210")
        with self.assertRaises(SlotUnavailable):
            services.create_booking(q2.customer, q2, local_contact_name="b", local_contact_phone="9876543210")

    def test_travel_buffer_blocks_back_to_back(self):
        self.book(self.customer(2))
        # Starts 30 min after the first ends: inside the 60 min buffer.
        with self.assertRaises(SlotUnavailable):
            self.book(self.customer(3), start=self.start + timedelta(minutes=150))

    def test_later_same_day_allowed(self):
        self.book(self.customer(2))
        later = self.book(self.customer(3), start=self.start + timedelta(hours=5))
        self.assertEqual(later.status, BookingStatus.HELD)

    def test_expired_hold_frees_slot_and_late_payment_is_refunded(self):
        first = self.book(self.customer(2))
        payment = services.start_payment(first.pk, first.customer)
        SlotReservation.objects.filter(booking=first).update(expires_at=timezone.now() - timedelta(seconds=1))
        second = self.book(self.customer(3))
        first.refresh_from_db()
        self.assertEqual(first.status, BookingStatus.EXPIRED)
        self.assertEqual(second.status, BookingStatus.HELD)
        services.confirm_payment(payment.pk, "pay_late")
        first.refresh_from_db()
        self.assertEqual(first.status, BookingStatus.EXPIRED)
        self.assertEqual(first.amount_refunded, first.advance_amount)

    def test_late_payment_reserves_again_when_still_free(self):
        b = self.book(self.customer(2))
        payment = services.start_payment(b.pk, b.customer)
        SlotReservation.objects.filter(booking=b).update(expires_at=timezone.now() - timedelta(seconds=1))
        from .tasks import expire_holds

        expire_holds()
        b.refresh_from_db()
        self.assertEqual(b.status, BookingStatus.EXPIRED)
        services.confirm_payment(payment.pk, "pay_late_ok")
        b.refresh_from_db()
        self.assertEqual(b.status, BookingStatus.PENDING)

    def test_artist_block_prevents_booking(self):
        services.add_block(self.artist.user, self.start - timedelta(hours=1), self.start + timedelta(hours=1))
        with self.assertRaises(SlotUnavailable):
            self.book(self.customer())


class CancellationTests(Fixtures, TestCase):
    def setUp(self):
        self.make_world()

    def test_customer_cancel_free_before_72h(self):
        b = self.confirm(self.book(self.customer()))
        services.customer_cancel(b.pk, b.customer, "Date changed")
        b.refresh_from_db()
        self.assertEqual(b.status, BookingStatus.CANCELLED_BY_CUSTOMER)
        self.assertEqual(b.cancellation_fee, 0)
        self.assertEqual(b.amount_refunded, b.amount_paid)

    def test_customer_cancel_within_72h_pays_fee(self):
        b = self.confirm(self.book(self.customer()))
        Booking.objects.filter(pk=b.pk).update(start_at=timezone.now() + timedelta(hours=30))
        services.customer_cancel(b.pk, b.customer)
        b.refresh_from_db()
        self.assertEqual(b.cancellation_fee, b.advance_amount)
        self.assertEqual(b.amount_refunded, b.amount_paid - b.advance_amount)
        share = Payout.objects.get(booking=b)
        self.assertEqual(share.net, (b.advance_amount * Decimal("0.7")).quantize(Decimal("1")))

    def test_artist_late_cancel_penalty_from_deposit(self):
        self.artist.deposit_balance = Decimal("3000")
        self.artist.save()
        b = self.confirm(self.book(self.customer()))
        Booking.objects.filter(pk=b.pk).update(start_at=timezone.now() + timedelta(hours=48))
        services.artist_cancel(b.pk, self.artist.user, "Sick")
        b.refresh_from_db()
        self.assertEqual(b.status, BookingStatus.CANCELLED_BY_ARTIST)
        self.assertEqual(b.amount_refunded, b.amount_paid)
        penalty = Penalty.objects.get(booking=b)
        self.assertEqual(penalty.amount, Decimal("2000"))
        self.assertEqual(penalty.from_deposit, Decimal("2000"))
        self.artist.refresh_from_db()
        self.assertEqual(self.artist.deposit_balance, Decimal("1000"))
        self.assertEqual(Strike.active_count(self.artist), 1)

    def test_artist_early_cancel_no_penalty(self):
        b = self.confirm(self.book(self.customer()))
        services.artist_cancel(b.pk, self.artist.user, "Family function")
        self.assertFalse(Penalty.objects.filter(booking=b).exists())

    def test_balance_deadline_cancels_with_fee(self):
        from .tasks import enforce_balance_deadline

        b = self.confirm(self.book(self.customer()))
        Booking.objects.filter(pk=b.pk).update(balance_due_at=timezone.now() - timedelta(minutes=1),
                                               start_at=timezone.now() + timedelta(hours=40))
        enforce_balance_deadline()
        b.refresh_from_db()
        self.assertEqual(b.status, BookingStatus.CANCELLED_BY_CUSTOMER)
        self.assertEqual(b.cancellation_fee, b.advance_amount)


class ConcurrencyTests(Fixtures, TransactionTestCase):
    """Many customers try to hold the same slot at the same moment: exactly one succeeds."""

    def setUp(self):
        self.make_world()

    def test_parallel_holds(self):
        quotes = [self.quote(self.customer(n)) for n in range(2, 12)]
        barrier = threading.Barrier(len(quotes))
        results = []

        def attempt(q):
            close_old_connections()
            try:
                barrier.wait()
                services.create_booking(q.customer, q, local_contact_name="x", local_contact_phone="9876543210")
                results.append("ok")
            except SlotUnavailable:
                results.append("conflict")
            except Exception as exc:  # noqa: BLE001
                results.append(f"error: {exc!r}")
            finally:
                connection.close()

        threads = [threading.Thread(target=attempt, args=(q,)) for q in quotes]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(results.count("ok"), 1, results)
        self.assertEqual(results.count("conflict"), len(quotes) - 1, results)
        self.assertEqual(SlotReservation.objects.filter(artist=self.artist, is_active=True).count(), 1)


class ApiTests(Fixtures, TestCase):
    def setUp(self):
        self.make_world()
        self.client = APIClient()

    def login(self, phone):
        from django.test import override_settings

        with override_settings(OTP_DEBUG_ECHO=True):
            r = self.client.post("/api/v1/auth/otp/request", {"phone": phone}, format="json")
        self.assertEqual(r.status_code, 202, r.content)
        r = self.client.post("/api/v1/auth/otp/verify", {"phone": phone, "code": r.json()["debug_code"]}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {r.json()['access']}")
        return r.json()["user"]

    def test_wrong_otp_attempts_are_counted(self):
        from apps.accounts.models import PhoneOTP

        self.client.post("/api/v1/auth/otp/request", {"phone": "9876500000"}, format="json")
        for _ in range(2):
            r = self.client.post("/api/v1/auth/otp/verify", {"phone": "9876500000", "code": "000000"}, format="json")
            self.assertEqual(r.status_code, 400)
        self.assertEqual(PhoneOTP.objects.get(phone="+919876500000").attempts, 2)

    def test_search_quote_and_idempotent_booking(self):
        self.customer(2)
        self.login("+919000000102")
        r = self.client.get("/api/v1/artists/", {"district": "hyderabad-ts"})
        self.assertEqual(r.json()["count"], 1)
        r = self.client.post("/api/v1/quotes", {
            "artist": self.artist.slug, "package": self.package.pk, "event_type": "church_wedding",
            "start_at": self.start.isoformat(), "venue_name": "CSI", "venue_address": "Secunderabad",
            "venue_district": self.district.pk, "venue_lat": "17.44", "venue_lng": "78.49"}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        body = {"quote_id": r.json()["id"], "local_contact_name": "Ravi", "local_contact_phone": "9876543210"}
        r1 = self.client.post("/api/v1/bookings/", body, format="json", HTTP_IDEMPOTENCY_KEY="k1")
        r2 = self.client.post("/api/v1/bookings/", body, format="json", HTTP_IDEMPOTENCY_KEY="k1")
        self.assertEqual(r1.status_code, 201, r1.content)
        self.assertEqual(r1.json()["id"], r2.json()["id"])
        self.assertEqual(Booking.objects.count(), 1)
        r = self.client.get("/api/v1/artists/", {"date": self.start.date().isoformat(),
                                                 "time": timezone.localtime(self.start).strftime("%H:%M")})
        self.assertEqual(r.json()["count"], 0)  # held artist no longer shows as free

    def test_artist_cannot_see_held_bookings_or_customer_phone_early(self):
        b = self.book(self.customer(2))
        self.login(self.artist.user.phone)
        self.assertEqual(self.client.get("/api/v1/bookings/").json()["count"], 0)
        self.pay(b)
        data = self.client.get(f"/api/v1/bookings/{b.pk}/").json()
        self.assertNotIn("phone", data["customer"])
        self.assertIsNone(data["local_contact"]["phone"])


class OrderTests(Fixtures, TestCase):
    """A singer plus add-on musicians in one checkout (apps/bookings/orders.py)."""

    def setUp(self):
        from . import orders

        self.orders = orders
        self.make_world()
        musician_user = User.objects.create_user("+919000000011", role="artist", full_name="Keys")
        self.keys = ArtistProfile.objects.create(
            user=musician_user, stage_name="Keys", category="keyboardist", base_city="Hyderabad",
            base_district=self.district, base_lat=HYD["lat"], base_lng=HYD["lng"], languages=["te"],
            event_types=["church_wedding"], verification_status="approved", listing_consent=True,
            agreement_version=AGREEMENT_VERSION, agreement_accepted_at=timezone.now(), buffer_minutes=30,
        )
        self.keys_pkg = Package.objects.create(artist=self.keys, name="Accompaniment", duration_minutes=120,
                                               price=Decimal("4000"))

    def quote_both(self, customer, start=None):
        results = self.orders.quote_order(
            customer, [{"artist": self.artist.slug, "package": self.package.pk},
                       {"artist": self.keys.slug, "package": self.keys_pkg.pk}],
            event_type="church_wedding", start_at=start or self.start, venue_name="CSI", venue_address="Secunderabad",
            venue_district=self.district, venue_lat=Decimal("17.44"), venue_lng=Decimal("78.49"),
        )
        return [r["quote"] for r in results if "quote" in r], results

    def order(self, customer, plan="advance"):
        quotes, _ = self.quote_both(customer)
        return self.orders.create_order(customer, [q.pk for q in quotes], plan,
                                        local_contact_name="Ravi", local_contact_phone="9876543210")

    def pay(self, payment):
        services.confirm_payment(payment.pk, f"pay_{payment.pk.hex[:10]}")

    def test_advance_order_pays_each_booking_its_advance(self):
        order, payment = self.order(self.customer())
        bookings = list(order.bookings.all())
        self.assertEqual(len(bookings), 2)
        self.assertEqual(payment.amount, sum(b.advance_amount for b in bookings))
        self.pay(payment)
        for b in order.bookings.all():
            self.assertEqual(b.status, BookingStatus.PENDING)
            self.assertEqual(b.amount_paid, b.advance_amount)

    def test_full_order_becomes_fully_paid_on_confirmation(self):
        order, payment = self.order(self.customer(), plan="full")
        self.assertEqual(payment.amount, sum(b.total for b in order.bookings.all()))
        self.pay(payment)
        for b in order.bookings.all():
            ev = b.event_verification
            ev.organiser_call_done = ev.venue_confirmed = ev.local_contact_confirmed = True
            ev.save()
            services.approve_event(b.pk, self.admin)
            services.artist_respond(b.pk, b.artist.user, True)
            b.refresh_from_db()
            self.assertEqual(b.status, BookingStatus.FULLY_PAID)

    def test_hold_is_all_or_nothing(self):
        # Someone else holds the keyboardist first; the whole order must fail and hold nothing.
        other = self.customer(5)
        q = services.create_quote(other, self.keys, self.keys_pkg, event_type="church_wedding", start_at=self.start,
                                  venue_name="x", venue_address="y", venue_state="TS", venue_district=self.district,
                                  venue_lat=Decimal("17.44"), venue_lng=Decimal("78.49"))
        mine, results = self.quote_both(self.customer(), start=self.start + timedelta(hours=6))
        services.create_booking(other, q, local_contact_name="a", local_contact_phone="9876543210")
        # Quote at the same time as the other hold reports the conflict for that artist only.
        _, clash = self.quote_both(self.customer(6))
        self.assertIn("error", clash[1])
        self.assertIn("quote", clash[0])
        # Force a race: quotes made before the other hold, booked after it.
        singer_q = services.create_quote(self.customer(7), self.artist, self.package, event_type="church_wedding",
                                         start_at=self.start + timedelta(days=1), venue_name="x", venue_address="y",
                                         venue_state="TS", venue_district=self.district, venue_lat=Decimal("17.44"),
                                         venue_lng=Decimal("78.49"))
        keys_q = services.create_quote(singer_q.customer, self.keys, self.keys_pkg, event_type="church_wedding",
                                       start_at=self.start + timedelta(days=1), venue_name="x", venue_address="y",
                                       venue_state="TS", venue_district=self.district, venue_lat=Decimal("17.44"),
                                       venue_lng=Decimal("78.49"))
        rival_q = services.create_quote(self.customer(8), self.keys, self.keys_pkg, event_type="church_wedding",
                                        start_at=self.start + timedelta(days=1), venue_name="x", venue_address="y",
                                        venue_state="TS", venue_district=self.district, venue_lat=Decimal("17.44"),
                                        venue_lng=Decimal("78.49"))
        services.create_booking(rival_q.customer, rival_q, local_contact_name="r", local_contact_phone="9876543210")
        held_before = SlotReservation.objects.filter(is_active=True).count()
        with self.assertRaises(SlotUnavailable):
            self.orders.create_order(singer_q.customer, [singer_q.pk, keys_q.pk], "advance",
                                     local_contact_name="a", local_contact_phone="9876543210")
        self.assertEqual(SlotReservation.objects.filter(is_active=True).count(), held_before)
        self.assertFalse(Booking.objects.filter(quote=singer_q).exists())
        self.assertTrue(mine)

    def test_one_artist_declines_only_their_share_is_refunded(self):
        order, payment = self.order(self.customer())
        self.pay(payment)
        keys_booking = order.bookings.get(artist=self.keys)
        singer_booking = order.bookings.get(artist=self.artist)
        with self.captureOnCommitCallbacks(execute=True):
            services.artist_respond(keys_booking.pk, self.keys.user, False, "Unavailable")
        keys_booking.refresh_from_db()
        singer_booking.refresh_from_db()
        self.assertEqual(keys_booking.status, BookingStatus.CLOSED)
        self.assertEqual(keys_booking.amount_refunded, keys_booking.advance_amount)
        self.assertEqual(singer_booking.status, BookingStatus.PENDING)
        self.assertEqual(singer_booking.amount_refunded, 0)
        refunds = Payment.objects.filter(kind="refund", refund_of=payment)
        self.assertEqual(sum(r.amount for r in refunds), keys_booking.advance_amount)

    def test_cancel_order_free_before_72h(self):
        order, payment = self.order(self.customer(), plan="full")
        self.pay(payment)
        self.orders.cancel_order(order.pk, order.customer)
        for b in order.bookings.all():
            self.assertEqual(b.status, BookingStatus.CANCELLED_BY_CUSTOMER)
            self.assertEqual(b.amount_refunded, b.total)

    def test_order_api(self):
        from django.test import override_settings

        cust = self.customer()
        client = APIClient()
        with override_settings(OTP_DEBUG_ECHO=True):
            code = client.post("/api/v1/auth/otp/request", {"phone": cust.phone}, format="json").json()["debug_code"]
        tok = client.post("/api/v1/auth/otp/verify", {"phone": cust.phone, "code": code}, format="json").json()["access"]
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {tok}")
        r = client.post("/api/v1/orders/quote", {
            "items": [{"artist": self.artist.slug, "package": self.package.pk}, {"artist": self.keys.slug, "package": self.keys_pkg.pk}],
            "event_type": "church_wedding", "start_at": self.start.isoformat(), "venue_name": "CSI",
            "venue_address": "Secunderabad", "venue_district": self.district.pk, "venue_lat": "17.44", "venue_lng": "78.49",
        }, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        body = r.json()
        ids = [i["quote"]["id"] for i in body["items"]]
        r = client.post("/api/v1/orders/", {"quote_ids": ids, "payment_plan": "full", "local_contact_name": "Ravi",
                                            "local_contact_phone": "9876543210"}, format="json", HTTP_IDEMPOTENCY_KEY="o1")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["payment"]["amount"], body["totals"]["total"])
        self.assertEqual(len(r.json()["bookings"]), 2)


class NotificationTargetTests(Fixtures, TestCase):
    """Each recipient's notification opens their own view: web `link` plus structured `data` for mobile apps."""

    def setUp(self):
        self.make_world()

    def latest(self, user, template):
        from apps.notifications.models import Notification

        return Notification.objects.filter(user=user, template=template, channel="in_app").latest("created_at")

    def test_confirmed_booking_links_artist_and_customer_to_their_pages(self):
        b = self.confirm(self.book(self.customer()))
        artist_note = self.latest(self.artist.user, "booking_confirmed")
        self.assertEqual(artist_note.link, f"/artist/bookings/{b.pk}")
        self.assertEqual(artist_note.data, {"type": "booking", "id": str(b.pk), "role": "artist"})
        customer_note = self.latest(b.customer, "booking_confirmed")
        self.assertEqual(customer_note.link, f"/bookings/{b.pk}")
        self.assertEqual(customer_note.data, {"type": "booking", "id": str(b.pk), "role": "customer"})
        request_note = self.latest(self.artist.user, "booking_request_artist")
        self.assertEqual(request_note.link, f"/artist/bookings/{b.pk}")

    def test_reminders_and_no_checkin_use_recipient_role(self):
        from .tasks import no_checkin_alerts, send_event_reminders

        b = self.confirm(self.book(self.customer()))
        Booking.objects.filter(pk=b.pk).update(start_at=timezone.now() + timedelta(hours=1),
                                               end_at=timezone.now() + timedelta(hours=3))
        send_event_reminders()
        self.assertEqual(self.latest(self.artist.user, "reminder").link, f"/artist/bookings/{b.pk}")
        self.assertEqual(self.latest(self.artist.user, "reminder").data["role"], "artist")
        self.assertEqual(self.latest(b.customer, "reminder").link, f"/bookings/{b.pk}")
        Booking.objects.filter(pk=b.pk).update(start_at=timezone.now() - timedelta(minutes=5))
        no_checkin_alerts()
        self.assertEqual(self.latest(self.artist.user, "no_checkin").link, f"/artist/bookings/{b.pk}")
        self.assertEqual(self.latest(b.customer, "no_checkin").data["role"], "customer")

    def test_order_payment_sends_customer_to_the_order(self):
        from . import orders

        cust = self.customer()
        q = self.quote(cust)
        order, payment = orders.create_order(cust, [q.pk], "advance", local_contact_name="Ravi",
                                             local_contact_phone="9876543210")
        services.confirm_payment(payment.pk, f"pay_{payment.pk.hex[:10]}")
        booking = order.bookings.get()
        note = self.latest(cust, "booking_pending_customer")
        self.assertEqual(note.link, f"/orders/{order.pk}")
        self.assertEqual(note.data, {"type": "order", "id": str(order.pk), "role": "customer",
                                     "booking_id": str(booking.pk)})
        self.assertEqual(self.latest(self.artist.user, "booking_request_artist").link,
                         f"/artist/bookings/{booking.pk}")

    def test_api_exposes_data(self):
        from apps.accounts.api import tokens_for

        b = self.confirm(self.book(self.customer()))
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens_for(self.artist.user)['access']}")
        items = client.get("/api/v1/notifications/").json()["results"]
        confirmed = next(i for i in items if i["template"] == "booking_confirmed")
        self.assertEqual(confirmed["link"], f"/artist/bookings/{b.pk}")
        self.assertEqual(confirmed["data"], {"type": "booking", "id": str(b.pk), "role": "artist"})
