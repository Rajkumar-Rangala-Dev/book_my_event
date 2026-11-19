"""End-to-end smoke test against a running API (development settings: OTP_DEBUG_ECHO=True, PAYMENT_PROVIDER=fake).

    python scripts/smoke_test.py [http://127.0.0.1:8000/api/v1]

Walks one booking through: customer login -> search -> quote -> hold -> advance -> second customer is
blocked from the same slot -> admin verifies event -> artist accepts -> confirmed -> balance paid.
The admin step runs the same service the Django admin "Approve event" action uses.
"""
import os
import sys
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import requests

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000/api/v1").rstrip("/")
IST = ZoneInfo("Asia/Kolkata")


def check(cond, msg):
    print(("  OK   " if cond else "  FAIL ") + msg)
    if not cond:
        sys.exit(1)


def login(phone, role="customer", name=""):
    r = requests.post(f"{BASE}/auth/otp/request", json={"phone": phone}, timeout=10)
    check(r.status_code == 202 and "debug_code" in r.json(), f"OTP requested for {phone}")
    r = requests.post(f"{BASE}/auth/otp/verify",
                      json={"phone": phone, "code": r.json()["debug_code"], "role": role, "full_name": name}, timeout=10)
    check(r.status_code == 200, f"Logged in as {r.json().get('user', {}).get('role')}")
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {r.json()['access']}"
    return s


def admin_approve(booking_id):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    import django

    django.setup()
    from apps.accounts.models import User
    from apps.bookings import services
    from apps.bookings.models import EventVerification

    admin = User.objects.filter(is_superuser=True).first()
    ev = EventVerification.objects.get(booking_id=booking_id)
    ev.organiser_call_done = ev.venue_confirmed = ev.local_contact_confirmed = True
    ev.save()
    services.approve_event(booking_id, admin, "Smoke test")


def main():
    print(f"Smoke test against {BASE}")
    r = requests.get(f"{BASE}/health", timeout=10)
    check(r.ok, "Health check")
    meta = requests.get(f"{BASE}/meta", timeout=10).json()
    check(len(meta["districts"]) == 61, f"{len(meta['districts'])} districts in AP and Telangana")

    customer = login("+919000000002")
    r = requests.get(f"{BASE}/artists/", params={"district": "hyderabad-ts"}, timeout=10)
    check(r.ok and r.json()["count"] >= 1, f"Search found {r.json()['count']} artists serving Hyderabad")
    artist = requests.get(f"{BASE}/artists/grace-melodies/", timeout=10).json()
    package = artist["packages"][0]
    district = next(d for d in meta["districts"] if d["slug"] == "hyderabad-ts")

    # A unique slot far enough ahead to pass the 72-hour minimum notice, avoiding Sunday morning.
    day = datetime.now(IST).date() + timedelta(days=20 + uuid.uuid4().int % 200)
    if day.weekday() == 6:
        day += timedelta(days=1)
    start = datetime(day.year, day.month, day.day, 16, 0, tzinfo=IST)
    body = {"artist": "grace-melodies", "package": package["id"], "event_type": "church_wedding",
            "start_at": start.isoformat(), "venue_name": "St. John's Church", "venue_address": "Secunderabad",
            "venue_district": district["id"], "venue_lat": "17.440000", "venue_lng": "78.498000"}
    r = customer.post(f"{BASE}/quotes", json=body, timeout=15)
    check(r.status_code == 201, f"Quote {r.json().get('total')} (advance {r.json().get('advance_amount')})")
    quote = r.json()

    key = str(uuid.uuid4())
    payload = {"quote_id": quote["id"], "local_contact_name": "Ravi", "local_contact_phone": "9876543210",
               "notes": "Processional: Yesu Raja"}
    r = customer.post(f"{BASE}/bookings/", json=payload, headers={"Idempotency-Key": key}, timeout=15)
    check(r.status_code == 201 and r.json()["status"] == "held", f"Booking {r.json().get('reference')} held")
    booking = r.json()
    r2 = customer.post(f"{BASE}/bookings/", json=payload, headers={"Idempotency-Key": key}, timeout=15)
    check(r2.json()["id"] == booking["id"], "Retried request returned the same booking (idempotent)")

    other = login("+919000000077", name="Second Customer")
    r = other.post(f"{BASE}/quotes", json=body, timeout=15)
    check(r.status_code == 409 and r.json()["error"]["code"] == "SLOT_UNAVAILABLE",
          "Second customer cannot get the same slot (409 SLOT_UNAVAILABLE)")

    r = customer.post(f"{BASE}/payments/{booking['payment']['id']}/simulate", timeout=15)
    check(r.ok and r.json()["status"] == "paid", "Advance paid")
    b = customer.get(f"{BASE}/bookings/{booking['id']}/", timeout=10).json()
    check(b["status"] == "pending", "Booking pending verification and artist response")

    artist_session = login("+919000000010", role="artist")
    view = artist_session.get(f"{BASE}/bookings/{booking['id']}/", timeout=10).json()
    check("phone" not in view["customer"], "Artist cannot see customer phone before confirmation")

    admin_approve(booking["id"])
    print("  OK   Admin verified the event")
    r = artist_session.post(f"{BASE}/bookings/{booking['id']}/respond", json={"accept": True}, timeout=10)
    check(r.ok and r.json()["status"] == "confirmed", "Artist accepted -> booking confirmed")
    view = artist_session.get(f"{BASE}/bookings/{booking['id']}/", timeout=10).json()
    check("phone" in view["customer"], "Contact details unlocked after confirmation")

    r = customer.get(f"{BASE}/bookings/{booking['id']}/cancel-preview", timeout=10)
    check(r.ok and r.json()["free"] is True, "Cancellation would be free (more than 72 hours ahead)")

    r = customer.post(f"{BASE}/bookings/{booking['id']}/pay", headers={"Idempotency-Key": str(uuid.uuid4())}, timeout=15)
    check(r.status_code == 201 and r.json()["kind"] == "balance", f"Balance order created for {r.json().get('amount')}")
    r = customer.post(f"{BASE}/payments/{r.json()['id']}/simulate", timeout=15)
    b = customer.get(f"{BASE}/bookings/{booking['id']}/", timeout=10).json()
    check(b["status"] == "fully_paid" and b["amount_paid"] == b["total"], f"Fully paid {b['amount_paid']} of {b['total']}")

    n = customer.get(f"{BASE}/notifications/", timeout=10).json()
    check(n["count"] >= 2, f"Customer received {n['count']} notifications")
    print(f"\nAll checks passed. Booking {b['reference']} on {start:%d %b %Y %H:%M} IST.")


if __name__ == "__main__":
    main()
