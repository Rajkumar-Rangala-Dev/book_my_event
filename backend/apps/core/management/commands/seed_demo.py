from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.core.files import File
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from apps.accounts.models import CustomerVerification, User, VerificationStatus
from apps.artists.models import AGREEMENT_VERSION, ArtistProfile, AvailabilityRule, Package, RepertoireItem
from apps.core.models import District

DEMO = [
    # stage name, category, district, city, tagline, years, group size, packages [(name, minutes, price, event types)]
    ("Grace Melodies", "solo_singer", "Hyderabad", "Secunderabad", "Soulful Telugu hymns for your wedding day", 12, 1,
     [("Wedding ceremony", 120, 15000, ["church_wedding", "engagement"]), ("Reception set", 180, 22000, ["reception"])]),
    ("Hosanna Worship Band", "worship_band", "NTR", "Vijayawada", "Full worship band for gospel meetings and conventions",
     9, 6, [("Worship night", 180, 45000, ["worship_night", "gospel_meeting", "convention"]),
            ("Wedding + reception", 300, 65000, ["church_wedding", "reception"])]),
    ("Psalms Choir Vizag", "choir", "Visakhapatnam", "Visakhapatnam", "Twenty-voice choir for carols and church weddings",
     15, 20, [("Christmas carols", 120, 30000, ["christmas"]), ("Wedding choir", 90, 25000, ["church_wedding"])]),
    ("Pastor's Keys", "keyboardist", "Guntur", "Guntur", "Keyboard accompaniment for services and weddings", 8, 1,
     [("Service accompaniment", 120, 6000, []), ("Wedding accompaniment", 180, 9000, ["church_wedding", "reception"])]),
    ("Sion Strings", "violinist", "Warangal", "Hanumakonda", "Violin for processionals and memorial services", 6, 1,
     [("Processional + service", 90, 8000, ["church_wedding", "memorial", "baptism"])]),
    ("Joyful Noise Duo", "duet", "Tirupati", "Tirupati", "Husband and wife duet, Telugu and Tamil worship", 10, 2,
     [("Prayer meeting", 90, 7000, ["prayer_meeting", "baptism"]), ("Wedding duet", 150, 14000, ["church_wedding"])]),
    ("Selah Pads", "octapad", "NTR", "Vijayawada", "Octapad and rhythm pads for weddings and conventions", 7, 1,
     [("Rhythm pads", 180, 5000, [])]),
    ("Shalom Drums", "drummer", "Hyderabad", "Secunderabad", "Live drums for worship nights and receptions", 11, 1,
     [("Live drums", 180, 7000, [])]),
    ("Zion Strings Guitar", "guitarist", "Guntur", "Guntur", "Acoustic and electric guitar for services and weddings", 9, 1,
     [("Guitar accompaniment", 150, 5500, [])]),
]

DEMO_MEDIA = Path(__file__).resolve().parent.parent / "demo_media"
DEMO_PHOTOS = ["singer", "band", "choir", "keys", "strings", "duo", "band", "band", "strings"]
# Demo-only career highlights (fictional, for local development).
DEMO_HIGHLIGHTS = [
    {"biggest_event": "Christmas Convention, LB Stadium, Hyderabad", "biggest_audience": 12000,
     "performed_with": "Hyderabad Christian Choir; St. John's Church choir", "achievements": "Two Telugu worship albums\nTrinity Grade 6 vocals"},
    {"biggest_event": "Gospel Crusade, Vijayawada", "biggest_audience": 25000,
     "performed_with": "Led worship for 40+ church conventions", "achievements": "Resident band, annual Easter convention"},
    {"biggest_event": "Carol Night, RK Beach, Visakhapatnam", "biggest_audience": 8000,
     "performed_with": "Andhra Christian Choir Festival", "achievements": "Twenty-voice SATB choir\nState choir festival winners 2024"},
    {"biggest_event": "Church centenary, Guntur", "biggest_audience": 3000,
     "performed_with": "Accompanied 300+ church weddings", "achievements": "Trinity Grade 8 keyboard"},
    {"biggest_event": "Easter Sunrise Service, Warangal Fort", "biggest_audience": 5000,
     "performed_with": "Telangana Youth Orchestra", "achievements": "Carnatic and Western violin"},
    {"biggest_event": "Tirupati Christian Convention", "biggest_audience": 6000,
     "performed_with": "Tamil and Telugu worship ministries", "achievements": "Bilingual worship duet"},
    {"biggest_event": "Andhra Pentecostal Convention, Vijayawada", "biggest_audience": 15000,
     "performed_with": "Hosanna Worship Band", "achievements": "Roland SPD-SX certified"},
    {"biggest_event": "Worship Night, Gachibowli Stadium, Hyderabad", "biggest_audience": 10000,
     "performed_with": "Touring drummer for three gospel albums", "achievements": "Rockschool Grade 8 drums"},
    {"biggest_event": "Christmas Carols, Guntur", "biggest_audience": 4000,
     "performed_with": "Grace Melodies; Pastor's Keys", "achievements": "Acoustic and electric, nylon and steel string"},
]

SONGS = [("hymn", "Yesu Raja"), ("keerthana", "Stuthi Patrudu"), ("wedding", "Pelli Pata"), ("carol", "Silent Night")]


class Command(BaseCommand):
    help = "Create demo artists, a demo customer and an admin for local development."

    def add_arguments(self, parser):
        parser.add_argument("--admin-password", default="", help="Password for admin +919000000001")
        parser.add_argument("--force", action="store_true", help="Allow when DEBUG is False")

    def handle(self, *args, admin_password, force, **opts):
        if not settings.DEBUG and not force:
            raise CommandError("Refusing to create demo data when DEBUG is False (use --force on a staging server).")
        if not District.objects.exists():
            raise CommandError("Run seed_districts first.")

        admin = User.objects.filter(phone="+919000000001").first()
        if not admin:
            if not admin_password:
                raise CommandError("Pass --admin-password for the demo admin account.")
            admin = User.objects.create_superuser("+919000000001", admin_password, full_name="Demo Admin")
            self.stdout.write("Admin: +919000000001")

        customer, _ = User.objects.get_or_create(phone="+919000000002",
                                                 defaults={"full_name": "Demo Customer", "role": "customer"})
        kyc, _ = CustomerVerification.objects.get_or_create(user=customer, defaults={"id_type": "aadhaar", "id_last4": "1234",
                                                                                     "address": "Demo address"})
        if not kyc.is_valid:
            kyc.approve(admin, "Demo")

        for i, (name, cat, district_name, city, tagline, years, size, packages) in enumerate(DEMO, start=10):
            district = District.objects.get(name=district_name)
            user, _ = User.objects.get_or_create(phone=f"+9190000000{i}", defaults={"full_name": name, "role": "artist"})
            artist, created = ArtistProfile.objects.get_or_create(user=user, defaults=dict(
                stage_name=name, category=cat, tagline=tagline, years_experience=years, group_size=size,
                bio=f"{name} has served churches across Andhra Pradesh and Telangana for {years} years.",
                languages=["te", "en"], event_types=sorted({e for p in packages for e in p[3]}) or ["church_wedding"],
                base_city=city, base_district=district, base_lat=district.lat, base_lng=district.lng,
                accepts_out_of_state=i % 2 == 0, home_church="Demo Church", equipment_provided="Own instruments",
                agreement_version=AGREEMENT_VERSION, agreement_accepted_at=timezone.now(), listing_consent=True,
                id_type="aadhaar", id_last4="0000", reference_name="Rev. Demo", reference_phone="+919000000099",
                payout_upi=f"demo{i}@upi",
            ))
            if created:
                for order, (pname, minutes, price, events) in enumerate(packages):
                    Package.objects.create(artist=artist, name=pname, duration_minutes=minutes, price=Decimal(price),
                                           event_types=events, order=order)
                for song_type, title in SONGS:
                    RepertoireItem.objects.create(artist=artist, song_type=song_type, title=title)
                AvailabilityRule.objects.create(artist=artist, weekday=6, start_time="07:00", end_time="12:00",
                                                note="Sunday service")
                artist.mark_approved(admin, "Demo artist")
            # Demo photo (CC0 stock image) and featured flag; also applied to artists from earlier runs.
            photo_name = DEMO_PHOTOS[i - 10]
            if not artist.photo:
                with open(DEMO_MEDIA / f"{photo_name}.webp", "rb") as fh:
                    artist.photo.save(f"{photo_name}.webp", File(fh), save=False)
            artist.is_featured = i in (10, 11)
            highlight = DEMO_HIGHLIGHTS[i - 10]
            for field, value in highlight.items():
                if not getattr(artist, field):
                    setattr(artist, field, value)
            artist.save(update_fields=["photo", "is_featured", *DEMO_HIGHLIGHTS[0].keys()])
            self.stdout.write(f"Artist: {artist.stage_name} ({artist.slug}) login {user.phone}")
        self.stdout.write(self.style.SUCCESS("Demo data ready. Customer login: +919000000002"))
        if artist.verification_status != VerificationStatus.APPROVED:
            self.stdout.write(self.style.WARNING("Some artists are not approved"))
