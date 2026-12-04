"""
Remove the fictional demo artists created by `seed_demo`, keeping real artists.

Demo artists are the accounts with phone numbers +919000000010 to +919000000099 (see seed_demo).
Real artists from `seed_real_artists` use +91900000200x and are never touched.

Artists that have bookings or payments cannot be deleted (the database protects that history),
so they are unlisted instead: hidden from search, profile pages and the home page.

Usage:
    python manage.py remove_demo_artists           # dry run: show what would happen
    python manage.py remove_demo_artists --apply   # do it
"""
from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models.deletion import ProtectedError

from apps.accounts.models import User
from apps.artists.models import ArtistProfile


class Command(BaseCommand):
    help = "Delete (or unlist, if they have booking history) the fictional demo artists."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="Make the changes (default is a dry run)")

    def handle(self, *args, apply, **opts):
        demo = ArtistProfile.objects.filter(user__phone__regex=r"^\+9190000000[1-9][0-9]$").select_related("user")
        for artist in demo:
            history = artist.bookings.count() + artist.payments.count() + artist.payouts.count()
            action = "unlist (has booking history)" if history else "delete"
            self.stdout.write(f"{artist.stage_name} ({artist.slug}, {artist.user.phone}): {action}")
            if not apply:
                continue
            if history:
                artist.is_listed = False
                artist.is_featured = False
                artist.save(update_fields=["is_listed", "is_featured"])
                continue
            try:
                with transaction.atomic():
                    User.objects.filter(pk=artist.user_id).delete()
            except ProtectedError:
                artist.is_listed = False
                artist.is_featured = False
                artist.save(update_fields=["is_listed", "is_featured"])
                self.stdout.write(f"  protected by related records, unlisted instead")
        remaining = ArtistProfile.objects.filter(is_listed=True).values_list("stage_name", flat=True)
        self.stdout.write(("" if apply else "[dry run] ") + "Listed artists after: " + ", ".join(remaining))
