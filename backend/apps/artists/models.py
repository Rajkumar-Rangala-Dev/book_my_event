import secrets
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone
from django.utils.text import slugify

from apps.accounts.models import IdType, VerificationStatus
from apps.core.models import District, EventType, Language, TimeStampedModel
from apps.core.storage import get_private_storage

AGREEMENT_VERSION = "2026-11-v1"


class ArtistCategory(models.TextChoices):
    SOLO_SINGER = "solo_singer", "Solo singer"
    WORSHIP_LEADER = "worship_leader", "Worship leader"
    DUET = "duet", "Duet"
    CHOIR = "choir", "Choir"
    WORSHIP_BAND = "worship_band", "Worship band"
    KEYBOARDIST = "keyboardist", "Keyboardist"
    DRUMMER = "drummer", "Drummer"
    OCTAPAD = "octapad", "Octapad player"
    GUITARIST = "guitarist", "Guitarist"
    BASSIST = "bassist", "Bass guitarist"
    TABLA = "tabla", "Tabla player"
    VIOLINIST = "violinist", "Violinist"
    FLUTIST = "flutist", "Flautist"


GROUP_CATEGORIES = {ArtistCategory.CHOIR, ArtistCategory.WORSHIP_BAND, ArtistCategory.DUET}


class SongType(models.TextChoices):
    HYMN = "hymn", "Hymns"
    KEERTHANA = "keerthana", "Keerthanalu"
    CONTEMPORARY = "contemporary", "Contemporary worship"
    WEDDING = "wedding", "Wedding songs"
    CAROL = "carol", "Christmas carols"
    GOSPEL = "gospel", "Gospel songs"
    INSTRUMENTAL = "instrumental", "Instrumental"


def artist_media_path(instance, filename):
    ext = filename.rsplit(".", 1)[-1].lower()[:5]
    return f"artists/{instance.artist_id}/{secrets.token_hex(8)}.{ext}"


def artist_photo_path(instance, filename):
    ext = filename.rsplit(".", 1)[-1].lower()[:5]
    return f"artists/{instance.user_id}/photo-{secrets.token_hex(6)}.{ext}"


def artist_kyc_path(instance, filename):
    ext = filename.rsplit(".", 1)[-1].lower()[:5]
    return f"kyc/artists/{instance.user_id}/{secrets.token_hex(8)}.{ext}"


class ArtistProfile(TimeStampedModel):
    REVERIFY_AFTER_DAYS = 365

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="artist_profile")
    stage_name = models.CharField(max_length=120)
    slug = models.SlugField(max_length=140, unique=True)
    category = models.CharField(max_length=20, choices=ArtistCategory.choices)
    tagline = models.CharField(max_length=160, blank=True)
    bio = models.TextField(blank=True)
    languages = ArrayField(models.CharField(max_length=2, choices=Language.choices), default=list)
    event_types = ArrayField(models.CharField(max_length=30, choices=EventType.choices), default=list)
    group_size = models.PositiveSmallIntegerField(default=1)
    home_church = models.CharField(max_length=150, blank=True)
    years_experience = models.PositiveSmallIntegerField(default=0)
    equipment_provided = models.TextField(blank=True, help_text="Sound system, instruments, etc.")
    # Career highlights shown on the profile (checked by our team during verification).
    biggest_event = models.CharField(max_length=200, blank=True, help_text="e.g. Christmas Convention 2025, LB Stadium, Hyderabad")
    biggest_audience = models.PositiveIntegerField(null=True, blank=True, help_text="Approximate audience at the biggest event")
    performed_with = models.TextField(blank=True, help_text="Artists, choirs, churches or ministries performed with")
    achievements = models.TextField(blank=True, help_text="One highlight per line: albums, awards, tours, training")
    photo = models.ImageField(upload_to=artist_photo_path, blank=True)

    # Location and travel (PRD 5.3, D11)
    base_city = models.CharField(max_length=80)
    base_district = models.ForeignKey(District, on_delete=models.PROTECT, related_name="based_artists")
    base_lat = models.DecimalField(max_digits=9, decimal_places=6)
    base_lng = models.DecimalField(max_digits=9, decimal_places=6)
    districts_served = models.ManyToManyField(District, related_name="served_by", blank=True)
    serves_all_districts = models.BooleanField(default=True, help_text="Serves every district in AP and Telangana")
    accepts_out_of_state = models.BooleanField(default=False)
    per_km_rate = models.DecimalField(
        max_digits=8, decimal_places=2, null=True, blank=True,
        help_text="Set by admin. Empty uses the platform default rate.",
    )
    buffer_minutes = models.PositiveSmallIntegerField(default=60, help_text="Gap kept free before and after each booking")
    max_bookings_per_day = models.PositiveSmallIntegerField(default=3)

    # Verification (PRD 5.1)
    verification_status = models.CharField(max_length=20, choices=VerificationStatus.choices, default=VerificationStatus.NOT_SUBMITTED)
    id_type = models.CharField(max_length=20, choices=IdType.choices, blank=True)
    id_last4 = models.CharField(max_length=4, blank=True)
    id_document = models.FileField(upload_to=artist_kyc_path, storage=get_private_storage, blank=True)
    reference_name = models.CharField(max_length=120, blank=True, help_text="Pastor or past organiser")
    reference_phone = models.CharField(max_length=16, blank=True)
    audition_link = models.URLField(blank=True)
    payout_upi = models.CharField(max_length=80, blank=True)
    payout_account_name = models.CharField(max_length=120, blank=True)
    payout_account_number = models.CharField(max_length=30, blank=True)
    payout_ifsc = models.CharField(max_length=11, blank=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    verified_at = models.DateTimeField(null=True, blank=True)
    reverify_due_at = models.DateTimeField(null=True, blank=True)
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    review_notes = models.TextField(blank=True)

    # Consent and agreement: no profile goes live without it.
    agreement_version = models.CharField(max_length=20, blank=True)
    agreement_accepted_at = models.DateTimeField(null=True, blank=True)
    agreement_ip = models.GenericIPAddressField(null=True, blank=True)
    listing_consent = models.BooleanField(default=False)
    is_listed = models.BooleanField(default=True, help_text="Artist can pause their listing")
    is_featured = models.BooleanField(default=False, help_text="Shown with the gold Featured treatment. Set by admin only.")

    # Reliability and deposit (PRD 5.8, 8)
    reliability_score = models.DecimalField(max_digits=5, decimal_places=1, default=Decimal("80.0"))
    deposit_required = models.BooleanField(default=False, help_text="Phase A group, or everyone after Phase B date")
    deposit_balance = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0"))
    completed_bookings = models.PositiveIntegerField(default=0)
    rating_avg = models.DecimalField(max_digits=3, decimal_places=2, default=Decimal("0"))
    rating_count = models.PositiveIntegerField(default=0)

    class Meta:
        indexes = [models.Index(fields=["verification_status", "is_listed"])]

    def __str__(self):
        return self.stage_name

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.stage_name)[:120] or "artist"
            slug = base
            while ArtistProfile.objects.filter(slug=slug).exclude(pk=self.pk).exists():
                slug = f"{base}-{secrets.token_hex(2)}"
            self.slug = slug
        super().save(*args, **kwargs)

    @property
    def is_group(self):
        return self.category in GROUP_CATEGORIES

    @property
    def is_bookable(self):
        return (
            self.verification_status == VerificationStatus.APPROVED
            and self.is_listed
            and self.listing_consent
            and self.user.is_active
            and not self.user.is_suspended
        )

    def required_deposit(self) -> Decimal:
        from apps.policies.models import get_policy

        return get_policy("deposit_group") if self.is_group else get_policy("deposit_solo")

    def deposit_ok(self) -> bool:
        from apps.policies.models import get_policy

        phase_b = get_policy("deposit_phase_b_date")
        must_hold = self.deposit_required or (phase_b is not None and timezone.localdate() >= phase_b)
        return (not must_hold) or self.deposit_balance >= self.required_deposit()

    def serves_district(self, district: District | None) -> bool:
        if district is None:
            return False
        if self.serves_all_districts:
            return True
        return district.pk == self.base_district_id or self.districts_served.filter(pk=district.pk).exists()

    def mark_approved(self, reviewer, notes=""):
        now = timezone.now()
        self.verification_status = VerificationStatus.APPROVED
        self.verified_at = now
        self.reverify_due_at = now + timedelta(days=self.REVERIFY_AFTER_DAYS)
        self.reviewer = reviewer
        self.review_notes = notes
        self.save()


class Package(TimeStampedModel):
    artist = models.ForeignKey(ArtistProfile, on_delete=models.CASCADE, related_name="packages")
    name = models.CharField(max_length=100)
    event_types = ArrayField(models.CharField(max_length=30, choices=EventType.choices), default=list)
    duration_minutes = models.PositiveIntegerField(validators=[MinValueValidator(30)])
    price = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(Decimal("500"))])
    inclusions = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["order", "price"]

    def __str__(self):
        return f"{self.artist} · {self.name}"


class RepertoireItem(models.Model):
    artist = models.ForeignKey(ArtistProfile, on_delete=models.CASCADE, related_name="repertoire")
    song_type = models.CharField(max_length=20, choices=SongType.choices)
    title = models.CharField(max_length=150, blank=True)
    language = models.CharField(max_length=2, choices=Language.choices, default=Language.TELUGU)

    class Meta:
        ordering = ["song_type", "title"]


class Media(models.Model):
    class Kind(models.TextChoices):
        IMAGE = "image", "Image"
        AUDIO = "audio", "Audio"
        VIDEO = "video", "Video file"
        VIDEO_LINK = "video_link", "Video link (YouTube etc.)"

    artist = models.ForeignKey(ArtistProfile, on_delete=models.CASCADE, related_name="media")
    kind = models.CharField(max_length=12, choices=Kind.choices)
    file = models.FileField(upload_to=artist_media_path, blank=True)
    url = models.URLField(blank=True)
    caption = models.CharField(max_length=150, blank=True)
    is_demo = models.BooleanField(default=True, help_text="Show in the Demo section (singing or playing demo)")
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]
        verbose_name_plural = "media"


class AvailabilityRule(models.Model):
    """Recurring weekly time when the artist is NOT available (e.g. Sunday morning service)."""

    artist = models.ForeignKey(ArtistProfile, on_delete=models.CASCADE, related_name="availability_rules")
    weekday = models.PositiveSmallIntegerField(choices=[(i, d) for i, d in enumerate(
        ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"])])
    start_time = models.TimeField()
    end_time = models.TimeField()
    note = models.CharField(max_length=100, blank=True)

    class Meta:
        ordering = ["weekday", "start_time"]


class DepositLedger(models.Model):
    class Entry(models.TextChoices):
        PAID = "paid", "Deposit paid"
        TOP_UP = "top_up", "Top-up"
        PENALTY = "penalty", "Penalty deducted"
        REFUND = "refund", "Refunded"
        ADJUSTMENT = "adjustment", "Admin adjustment"

    artist = models.ForeignKey(ArtistProfile, on_delete=models.CASCADE, related_name="deposit_entries")
    entry = models.CharField(max_length=12, choices=Entry.choices)
    amount = models.DecimalField(max_digits=10, decimal_places=2, help_text="Positive adds, negative deducts")
    balance_after = models.DecimalField(max_digits=10, decimal_places=2)
    reference = models.CharField(max_length=120, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class Penalty(TimeStampedModel):
    class Status(models.TextChoices):
        APPLIED = "applied", "Applied"
        WAIVED = "waived", "Waived"

    class Reason(models.TextChoices):
        LATE_CANCEL_72H = "late_cancel_72h", "Cancelled within 72 hours"
        LATE_CANCEL_24H = "late_cancel_24h", "Cancelled within 24 hours"
        NO_SHOW = "no_show", "No-show"

    artist = models.ForeignKey(ArtistProfile, on_delete=models.CASCADE, related_name="penalties")
    booking = models.ForeignKey("bookings.Booking", on_delete=models.PROTECT, related_name="penalties")
    reason = models.CharField(max_length=20, choices=Reason.choices)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    from_deposit = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0"))
    outstanding = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0"),
                                      help_text="Still owed; deducted from future payouts")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.APPLIED)
    waived_reason = models.CharField(max_length=255, blank=True)

    class Meta:
        verbose_name_plural = "penalties"


class Strike(models.Model):
    artist = models.ForeignKey(ArtistProfile, on_delete=models.CASCADE, related_name="strikes")
    booking = models.ForeignKey("bookings.Booking", on_delete=models.PROTECT, related_name="strikes")
    reason = models.CharField(max_length=120)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    is_void = models.BooleanField(default=False)

    @classmethod
    def active_count(cls, artist) -> int:
        return cls.objects.filter(artist=artist, is_void=False, expires_at__gt=timezone.now()).count()
