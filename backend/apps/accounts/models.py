import hashlib
import hmac
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.validators import RegexValidator
from django.db import models
from django.db.models import F
from django.utils import timezone

from apps.core.models import District, TimeStampedModel
from apps.core.storage import get_private_storage

indian_mobile = RegexValidator(r"^\+91[6-9]\d{9}$", "Enter a valid Indian mobile number, e.g. +919876543210.")


def normalize_phone(raw: str) -> str:
    digits = "".join(ch for ch in (raw or "") if ch.isdigit())
    if len(digits) == 10:
        digits = "91" + digits
    if len(digits) == 12 and digits.startswith("91"):
        return "+" + digits
    return "+" + digits if digits else ""


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, phone, password=None, **extra):
        phone = normalize_phone(phone)
        if not phone:
            raise ValueError("Phone is required")
        user = self.model(phone=phone, **extra)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.full_clean(exclude=["password"])
        user.save(using=self._db)
        return user

    def create_superuser(self, phone, password=None, **extra):
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        extra.setdefault("role", User.Role.ADMIN)
        return self.create_user(phone, password, **extra)


class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        CUSTOMER = "customer", "Customer"
        ARTIST = "artist", "Artist"
        ADMIN = "admin", "Admin"

    phone = models.CharField(max_length=16, unique=True, validators=[indian_mobile])
    email = models.EmailField(blank=True)
    full_name = models.CharField(max_length=120, blank=True)
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.CUSTOMER)
    preferred_language = models.CharField(max_length=2, choices=settings.LANGUAGES, default="en")
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    is_suspended = models.BooleanField(default=False)
    suspension_reason = models.CharField(max_length=255, blank=True)
    date_joined = models.DateTimeField(default=timezone.now)

    objects = UserManager()

    USERNAME_FIELD = "phone"
    REQUIRED_FIELDS: list[str] = []

    def __str__(self):
        return f"{self.full_name or 'User'} ({self.phone})"

    @property
    def is_artist(self):
        return self.role == self.Role.ARTIST

    @property
    def is_customer(self):
        return self.role == self.Role.CUSTOMER

    @property
    def is_verified_customer(self):
        v = getattr(self, "customer_verification", None)
        return bool(v and v.is_valid)


def _hash_code(phone: str, code: str) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), f"{phone}:{code}".encode(), hashlib.sha256).hexdigest()


class PhoneOTP(models.Model):
    MAX_ATTEMPTS = 5
    TTL_MINUTES = 10

    phone = models.CharField(max_length=16, db_index=True)
    code_hash = models.CharField(max_length=64)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    consumed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    @classmethod
    def issue(cls, phone: str) -> tuple["PhoneOTP", str]:
        code = f"{secrets.randbelow(1_000_000):06d}"
        cls.objects.filter(phone=phone, consumed_at__isnull=True).update(consumed_at=timezone.now())
        otp = cls.objects.create(
            phone=phone,
            code_hash=_hash_code(phone, code),
            expires_at=timezone.now() + timedelta(minutes=cls.TTL_MINUTES),
        )
        return otp, code

    def verify(self, code: str) -> bool:
        now = timezone.now()
        if self.consumed_at or self.expires_at < now:
            return False
        # Count the attempt in one UPDATE so parallel guesses cannot go past MAX_ATTEMPTS.
        live = PhoneOTP.objects.filter(pk=self.pk, consumed_at__isnull=True)
        if not live.filter(attempts__lt=self.MAX_ATTEMPTS).update(attempts=F("attempts") + 1):
            return False
        self.refresh_from_db(fields=["attempts"])
        if not hmac.compare_digest(self.code_hash, _hash_code(self.phone, code.strip())):
            return False
        if not live.update(consumed_at=now):  # used by a parallel request
            return False
        self.consumed_at = now
        return True


class VerificationStatus(models.TextChoices):
    NOT_SUBMITTED = "not_submitted", "Not submitted"
    PENDING = "pending", "Pending review"
    CHANGES_REQUESTED = "changes_requested", "Changes requested"
    APPROVED = "approved", "Approved"
    REJECTED = "rejected", "Rejected"


class IdType(models.TextChoices):
    AADHAAR = "aadhaar", "Aadhaar"
    VOTER_ID = "voter_id", "Voter ID"
    PASSPORT = "passport", "Passport"
    DRIVING_LICENCE = "driving_licence", "Driving licence"
    PAN = "pan", "PAN"


def kyc_upload_path(instance, filename):
    ext = filename.rsplit(".", 1)[-1].lower()[:5]
    return f"kyc/{instance.user_id}/{secrets.token_hex(8)}.{ext}"


class CustomerVerification(TimeStampedModel):
    """Customer KYC (PRD 5.2). Required before any booking is confirmed."""

    VALID_FOR_DAYS = 730

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="customer_verification")
    status = models.CharField(max_length=20, choices=VerificationStatus.choices, default=VerificationStatus.NOT_SUBMITTED)
    id_type = models.CharField(max_length=20, choices=IdType.choices, blank=True)
    id_last4 = models.CharField(max_length=4, blank=True, help_text="Only the last 4 characters are stored")
    id_document = models.FileField(upload_to=kyc_upload_path, storage=get_private_storage, blank=True)
    address = models.TextField(blank=True)
    district = models.ForeignKey(District, null=True, blank=True, on_delete=models.SET_NULL)
    city = models.CharField(max_length=80, blank=True)
    church_name = models.CharField(max_length=150, blank=True)
    pastor_name = models.CharField(max_length=120, blank=True)
    pastor_phone = models.CharField(max_length=16, blank=True)
    provider_ref = models.CharField(max_length=100, blank=True)
    reviewer = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_notes = models.TextField(blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        # Grants access to uploaded ID documents (customer and artist) through the admin private-document link.
        permissions = [("view_kyc_document", "Can open KYC / ID documents")]

    def __str__(self):
        return f"KYC {self.user} [{self.status}]"

    @property
    def is_valid(self):
        return self.status == VerificationStatus.APPROVED and (self.expires_at is None or self.expires_at > timezone.now())

    def approve(self, reviewer, notes=""):
        self.status = VerificationStatus.APPROVED
        self.reviewer = reviewer
        self.reviewed_at = timezone.now()
        self.review_notes = notes
        self.expires_at = timezone.now() + timedelta(days=self.VALID_FOR_DAYS)
        self.save()

    def reject(self, reviewer, notes, changes_only=False):
        self.status = VerificationStatus.CHANGES_REQUESTED if changes_only else VerificationStatus.REJECTED
        self.reviewer = reviewer
        self.reviewed_at = timezone.now()
        self.review_notes = notes
        self.save()
