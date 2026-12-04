"""
Create or update listings for real, consenting artists.

The project owner confirmed each artist agreed to be listed and to the use of their publicly
available photos. Photos are the artists' own official YouTube channel pictures, stored in
`apps/core/management/artist_photos/`.

Details we could not confirm from public sources (base city, prices) are left as `None` in ARTISTS
and the command refuses to run until they are filled in, so no made-up price or city reaches the
live site.

Usage:
    python manage.py seed_real_artists            # create or update
    python manage.py seed_real_artists --remove   # unlist and delete these profiles again
"""
from decimal import Decimal
from pathlib import Path

from django.core.files import File
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.artists.models import AGREEMENT_VERSION, ArtistProfile, Package
from apps.core.models import District

PHOTOS = Path(__file__).resolve().parent.parent / "artist_photos"

# slug, stage name, category, group size, district, city, tagline, YouTube channel, packages
# Each package: (name, minutes, price in rupees, event types). Fill every None before running.
ARTISTS = [
    {
        "slug": "nissy-john", "name": "Nissy John", "category": "solo_singer", "group_size": 1,
        "district": "Hyderabad", "city": "Hyderabad",
        "tagline": "Telugu Christian singer",
        "youtube": "https://www.youtube.com/@SingerNissyJohn",
        "packages": [("Church service or wedding", 120, 10000, ["church_wedding", "gospel_meeting", "christmas"])],
    },
    {
        "slug": "jk-christopher", "name": "JK Christopher", "category": "solo_singer", "group_size": 1,
        "district": "Hyderabad", "city": "Hyderabad",  # Hyderabad per viberate.com/artist/jk-christopher
        "tagline": "Telugu Christian singer, composer and music director",
        "youtube": "https://www.youtube.com/@jkchristopher",
        "packages": [("Worship concert", 150, 10000, ["gospel_meeting", "worship_night", "convention", "christmas"])],
    },
    {
        "slug": "philip-and-sharon", "name": "Philip & Sharon", "category": "duet", "group_size": 2,
        "district": "Hyderabad", "city": "Hyderabad",
        "tagline": "Philip Gariki and Sharon Philip, Telugu gospel singers",
        "youtube": "https://www.youtube.com/@PhilipSharonGospelsingers",
        "packages": [("Worship duet", 150, 10000, ["church_wedding", "gospel_meeting", "worship_night", "christmas"])],
    },
    {
        "slug": "sharon-sisters", "name": "Sharon Sisters", "category": "choir", "group_size": 3,
        "district": "Hyderabad", "city": "Hyderabad",
        "tagline": "Telugu Christian worship trio",
        "youtube": "https://www.youtube.com/@Sharonsisters",
        "packages": [("Worship set", 150, 10000, ["church_wedding", "gospel_meeting", "worship_night", "christmas"])],
    },
    {
        "slug": "joshua-gariki", "name": "Joshua Gariki", "category": "solo_singer", "group_size": 1,
        "district": "Hyderabad", "city": "Hyderabad",
        "tagline": "Telugu Christian singer and songwriter",
        "youtube": "https://www.youtube.com/@JoshuaGariki",
        "packages": [("Church service or wedding", 120, 10000, ["church_wedding", "gospel_meeting", "christmas"])],
    },
]


class Command(BaseCommand):
    help = "Create or update listings for real artists who consented to be on the platform."

    def add_arguments(self, parser):
        parser.add_argument("--remove", action="store_true", help="Delete these profiles and their user accounts")

    def handle(self, *args, remove, **opts):
        if remove:
            users = User.objects.filter(artist_profile__slug__in=[a["slug"] for a in ARTISTS])
            n = users.count()
            users.delete()
            self.stdout.write(self.style.SUCCESS(f"Removed {n} artist profiles."))
            return

        missing = [f'{a["name"]}: {field}' for a in ARTISTS for field in ("district", "city") if not a[field]]
        missing += [f'{a["name"]}: price for "{p[0]}"' for a in ARTISTS for p in a["packages"] if p[2] is None]
        if missing:
            raise CommandError("Fill these in ARTISTS before running:\n  " + "\n  ".join(missing))

        admin = User.objects.filter(is_superuser=True).order_by("id").first()
        if not admin:
            raise CommandError("No admin account found to record as the reviewer.")

        for a in ARTISTS:
            with transaction.atomic():
                self._upsert(a, admin)

    def _upsert(self, a, admin):
        district = District.objects.get(name=a["district"])
        # Placeholder login until the artist claims the account; the number is never shown publicly.
        phone = f"+91900000{2000 + ARTISTS.index(a):04d}"
        user, _ = User.objects.get_or_create(phone=phone, defaults={"full_name": a["name"], "role": "artist"})
        artist, created = ArtistProfile.objects.update_or_create(user=user, defaults=dict(
            slug=a["slug"], stage_name=a["name"], category=a["category"], group_size=a["group_size"],
            tagline=a["tagline"], bio=f'{a["tagline"]}. Watch and listen on the official YouTube channel: {a["youtube"]}',
            languages=["te"], event_types=sorted({e for p in a["packages"] for e in p[3]}),
            base_city=a["city"], base_district=district, base_lat=district.lat, base_lng=district.lng,
            serves_all_districts=True, audition_link=a["youtube"],
            agreement_version=AGREEMENT_VERSION, agreement_accepted_at=timezone.now(), listing_consent=True, is_listed=True,
        ))
        if not artist.photo:
            with open(PHOTOS / f'{a["slug"].replace("-and-", "-")}.webp', "rb") as fh:
                artist.photo.save(f'{a["slug"]}.webp', File(fh), save=True)
        artist.packages.all().delete()
        for order, (name, minutes, price, events) in enumerate(a["packages"]):
            Package.objects.create(artist=artist, name=name, duration_minutes=minutes, price=Decimal(price),
                                   event_types=events, order=order)
        if artist.verification_status != "approved":
            artist.mark_approved(admin, "Real artist, consent confirmed by project owner")
        self.stdout.write(f'{"Created" if created else "Updated"}: {artist.stage_name} (/artists/{artist.slug})')
