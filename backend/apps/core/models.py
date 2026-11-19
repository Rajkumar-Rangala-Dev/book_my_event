from django.db import models


class TimeStampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class State(models.TextChoices):
    ANDHRA_PRADESH = "AP", "Andhra Pradesh"
    TELANGANA = "TS", "Telangana"
    OTHER = "OT", "Other state"


SERVICE_STATES = {State.ANDHRA_PRADESH, State.TELANGANA}


class District(models.Model):
    """Districts of AP and Telangana. Editable in admin when districts are reorganised."""

    name = models.CharField(max_length=80)
    name_te = models.CharField("Name (Telugu)", max_length=80, blank=True)
    state = models.CharField(max_length=2, choices=State.choices)
    slug = models.SlugField(max_length=90, unique=True)
    # Approximate headquarters location, used as a map default.
    lat = models.DecimalField(max_digits=9, decimal_places=6)
    lng = models.DecimalField(max_digits=9, decimal_places=6)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["state", "name"]
        unique_together = [("state", "name")]

    def __str__(self):
        return f"{self.name} ({self.state})"


class EventType(models.TextChoices):
    """Christian events only (PRD D12)."""

    CHURCH_WEDDING = "church_wedding", "Church wedding"
    ENGAGEMENT = "engagement", "Engagement / betrothal"
    RECEPTION = "reception", "Wedding reception"
    GOSPEL_MEETING = "gospel_meeting", "Gospel meeting / crusade"
    CHRISTMAS = "christmas", "Christmas program / carols"
    CHURCH_ANNIVERSARY = "church_anniversary", "Church anniversary"
    BAPTISM = "baptism", "Baptism / dedication"
    PRAYER_MEETING = "prayer_meeting", "Birthday / housewarming prayer meeting"
    MEMORIAL = "memorial", "Memorial service"
    WORSHIP_NIGHT = "worship_night", "Youth / worship night"
    CONVENTION = "convention", "Convention / retreat"


class Language(models.TextChoices):
    TELUGU = "te", "Telugu"
    ENGLISH = "en", "English"
    TAMIL = "ta", "Tamil"
    HINDI = "hi", "Hindi"
    KANNADA = "kn", "Kannada"
    MALAYALAM = "ml", "Malayalam"
