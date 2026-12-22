from datetime import datetime, time, timedelta

from django.db import transaction
from django.db.backends.postgresql.psycopg_any import DateTimeTZRange
from django.db.models import Min, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_time
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import IdType, VerificationStatus
from apps.bookings import services as booking_services
from apps.bookings.models import Review, SlotReservation
from apps.core.exceptions import DomainError
from apps.core.models import District, EventType, Language
from apps.core.permissions import HasArtistProfile, IsArtist
from apps.payments.models import Payment

from .models import (
    AGREEMENT_VERSION, ArtistProfile, AvailabilityRule, DepositLedger, Media, Package, Penalty, RepertoireItem,
    Strike,
)

IMAGE_TYPES = {"jpg", "jpeg", "png", "webp"}
AUDIO_TYPES = {"mp3", "m4a", "aac", "ogg", "wav"}
VIDEO_TYPES = {"mp4", "webm", "mov"}
LIMITS_MB = {"image": 5, "audio": 10, "video": 60}
DOC_TYPES = {"pdf", "jpg", "jpeg", "png", "webp"}


def _check_file(f, allowed: set, max_mb: int):
    ext = f.name.rsplit(".", 1)[-1].lower()
    if ext not in allowed:
        raise serializers.ValidationError(f"Allowed file types: {', '.join(sorted(allowed))}.")
    if f.size > max_mb * 1024 * 1024:
        raise serializers.ValidationError(f"File must be {max_mb} MB or smaller.")
    return f


# --------------------------------------------------------------------------- serializers

class PackageSerializer(serializers.ModelSerializer):
    event_types = serializers.ListField(child=serializers.ChoiceField(choices=EventType.choices), required=False)

    class Meta:
        model = Package
        fields = ["id", "name", "event_types", "duration_minutes", "price", "inclusions", "is_active", "order"]


class RepertoireSerializer(serializers.ModelSerializer):
    class Meta:
        model = RepertoireItem
        fields = ["id", "song_type", "title", "language"]


class MediaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Media
        fields = ["id", "kind", "file", "url", "caption", "is_demo", "order"]

    def validate(self, attrs):
        kind = attrs.get("kind", getattr(self.instance, "kind", None))
        f, url = attrs.get("file"), attrs.get("url")
        if kind == Media.Kind.VIDEO_LINK:
            if not url:
                raise serializers.ValidationError({"url": "Add the video link."})
            if not any(h in url for h in ("youtube.com", "youtu.be", "vimeo.com", "instagram.com", "facebook.com")):
                raise serializers.ValidationError({"url": "Use a YouTube, Vimeo, Instagram or Facebook link."})
        elif f:
            allowed = {"image": IMAGE_TYPES, "audio": AUDIO_TYPES, "video": VIDEO_TYPES}.get(kind, IMAGE_TYPES)
            _check_file(f, allowed, LIMITS_MB.get(kind, 5))
        elif not self.instance:
            raise serializers.ValidationError({"file": "Upload a file."})
        return attrs


class AvailabilityRuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = AvailabilityRule
        fields = ["id", "weekday", "start_time", "end_time", "note"]

    def validate(self, attrs):
        if attrs["end_time"] <= attrs["start_time"]:
            raise serializers.ValidationError("End time must be after start time.")
        return attrs


class ReviewPublicSerializer(serializers.ModelSerializer):
    author_name = serializers.SerializerMethodField()
    event_type = serializers.CharField(source="booking.event_type")

    class Meta:
        model = Review
        fields = ["id", "rating", "punctuality", "conduct", "text", "artist_reply", "author_name", "event_type",
                  "created_at"]

    def get_author_name(self, obj):
        name = (obj.author.full_name or "Customer").split()
        return name[0] + (f" {name[-1][0]}." if len(name) > 1 else "")


class ArtistCardSerializer(serializers.ModelSerializer):
    district = serializers.CharField(source="base_district.name")
    state = serializers.CharField(source="base_district.state")
    starting_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    photo = serializers.ImageField(read_only=True)
    category_label = serializers.CharField(source="get_category_display")

    class Meta:
        model = ArtistProfile
        fields = ["id", "slug", "stage_name", "category", "category_label", "tagline", "photo", "base_city", "district",
                  "state", "languages", "event_types", "starting_price", "reliability_score", "rating_avg",
                  "rating_count", "completed_bookings", "years_experience", "accepts_out_of_state", "group_size",
                  "is_featured"]


class ArtistDetailSerializer(ArtistCardSerializer):
    packages = serializers.SerializerMethodField()
    repertoire = RepertoireSerializer(many=True)
    media = MediaSerializer(many=True)
    reviews = serializers.SerializerMethodField()
    districts_served = serializers.SerializerMethodField()
    weekly_unavailability = AvailabilityRuleSerializer(source="availability_rules", many=True)
    base_lat = serializers.DecimalField(max_digits=9, decimal_places=6)
    base_lng = serializers.DecimalField(max_digits=9, decimal_places=6)

    class Meta(ArtistCardSerializer.Meta):
        fields = ArtistCardSerializer.Meta.fields + [
            "bio", "home_church", "equipment_provided", "biggest_event", "biggest_audience", "performed_with",
            "achievements", "packages", "repertoire", "media", "reviews",
            "serves_all_districts", "districts_served", "weekly_unavailability", "base_lat", "base_lng",
        ]

    def get_packages(self, obj):
        return PackageSerializer(obj.packages.filter(is_active=True), many=True).data

    def get_reviews(self, obj):
        return ReviewPublicSerializer(obj.reviews.filter(is_hidden=False).select_related("author", "booking")[:10],
                                      many=True).data

    def get_districts_served(self, obj):
        if obj.serves_all_districts:
            return []
        return [d.name for d in obj.districts_served.all()]


class MyProfileSerializer(serializers.ModelSerializer):
    """What an artist can edit about themselves. Verification and rates are admin-only."""

    base_district = serializers.PrimaryKeyRelatedField(queryset=District.objects.filter(is_active=True))
    districts_served = serializers.PrimaryKeyRelatedField(queryset=District.objects.filter(is_active=True), many=True,
                                                          required=False)
    languages = serializers.ListField(child=serializers.ChoiceField(choices=Language.choices))
    event_types = serializers.ListField(child=serializers.ChoiceField(choices=EventType.choices))
    required_deposit = serializers.SerializerMethodField()
    deposit_ok = serializers.SerializerMethodField()
    active_strikes = serializers.SerializerMethodField()
    has_id_document = serializers.SerializerMethodField()

    class Meta:
        model = ArtistProfile
        fields = [
            "id", "slug", "stage_name", "category", "tagline", "bio", "languages", "event_types", "group_size",
            "home_church", "years_experience", "equipment_provided", "biggest_event", "biggest_audience",
            "performed_with", "achievements", "photo", "base_city", "base_district",
            "base_lat", "base_lng", "districts_served", "serves_all_districts", "accepts_out_of_state",
            "buffer_minutes", "max_bookings_per_day", "is_listed",
            # read only
            "per_km_rate", "verification_status", "review_notes", "verified_at", "reverify_due_at",
            "agreement_version", "agreement_accepted_at", "reliability_score", "deposit_required",
            "deposit_balance", "required_deposit", "deposit_ok", "active_strikes", "rating_avg", "rating_count",
            "completed_bookings", "has_id_document", "reference_name", "reference_phone", "audition_link",
            "payout_upi", "payout_account_name", "payout_ifsc",
        ]
        read_only_fields = [
            "id", "slug", "per_km_rate", "verification_status", "review_notes", "verified_at", "reverify_due_at",
            "agreement_version", "agreement_accepted_at", "reliability_score", "deposit_required",
            "deposit_balance", "rating_avg", "rating_count", "completed_bookings", "reference_name",
            "reference_phone", "audition_link", "payout_upi", "payout_account_name", "payout_ifsc",
        ]
        extra_kwargs = {"photo": {"required": False}}

    def validate_photo(self, f):
        return _check_file(f, IMAGE_TYPES, 5) if f else f

    def validate(self, attrs):
        lat, lng = attrs.get("base_lat"), attrs.get("base_lng")
        if lat is not None and not (5 <= float(lat) <= 38 and 67 <= float(lng or 0) <= 98):
            raise serializers.ValidationError({"base_lat": "Pick your base location on the map."})
        district = attrs.get("base_district")
        if district and district.state not in ("AP", "TS"):
            raise serializers.ValidationError({"base_district": "Base must be in AP or Telangana."})
        return attrs

    def get_required_deposit(self, obj):
        return str(obj.required_deposit())

    def get_deposit_ok(self, obj):
        return obj.deposit_ok()

    def get_active_strikes(self, obj):
        return Strike.active_count(obj)

    def get_has_id_document(self, obj):
        return bool(obj.id_document)


class VerificationSubmitSerializer(serializers.Serializer):
    id_type = serializers.ChoiceField(choices=IdType.choices)
    id_number = serializers.CharField(min_length=4, max_length=20)
    id_document = serializers.FileField()
    reference_name = serializers.CharField(max_length=120)
    reference_phone = serializers.CharField(max_length=16)
    audition_link = serializers.URLField(required=False, allow_blank=True)
    payout_upi = serializers.CharField(max_length=80, required=False, allow_blank=True)
    payout_account_name = serializers.CharField(max_length=120, required=False, allow_blank=True)
    payout_account_number = serializers.CharField(max_length=30, required=False, allow_blank=True)
    payout_ifsc = serializers.RegexField(r"^[A-Z]{4}0[A-Z0-9]{6}$", required=False, allow_blank=True)
    accept_agreement = serializers.BooleanField()
    listing_consent = serializers.BooleanField()

    def validate_id_document(self, f):
        return _check_file(f, DOC_TYPES, 5)

    def validate(self, attrs):
        if not (attrs["accept_agreement"] and attrs["listing_consent"]):
            raise serializers.ValidationError("You must accept the artist agreement and agree to be listed.")
        if not attrs.get("payout_upi") and not (attrs.get("payout_account_number") and attrs.get("payout_ifsc")):
            raise serializers.ValidationError("Add a UPI ID or bank account for payouts.")
        return attrs


# --------------------------------------------------------------------------- public

def bookable_artists():
    return (
        ArtistProfile.objects.filter(
            verification_status=VerificationStatus.APPROVED, is_listed=True, listing_consent=True,
            user__is_active=True, user__is_suspended=False,
        )
        .select_related("base_district", "user")
        .annotate(starting_price=Min("packages__price", filter=Q(packages__is_active=True)))
    )


class ArtistViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [AllowAny]
    lookup_field = "slug"

    def get_serializer_class(self):
        return ArtistDetailSerializer if self.action == "retrieve" else ArtistCardSerializer

    def get_queryset(self):
        qs = bookable_artists()
        if self.action == "retrieve":
            return qs.prefetch_related("repertoire", "media", "availability_rules", "districts_served")
        p = self.request.query_params
        if p.get("q"):
            qs = qs.filter(Q(stage_name__icontains=p["q"]) | Q(tagline__icontains=p["q"]) | Q(base_city__icontains=p["q"]))
        if p.get("category"):
            qs = qs.filter(category__in=p["category"].split(","))
        if p.get("language"):
            qs = qs.filter(languages__overlap=p["language"].split(","))
        if p.get("event_type"):
            qs = qs.filter(event_types__contains=[p["event_type"]])
        if p.get("song_type"):
            qs = qs.filter(repertoire__song_type=p["song_type"])
        if p.get("district"):
            d = District.objects.filter(Q(slug=p["district"]) | Q(pk__in=[p["district"]] if p["district"].isdigit() else [])).first()
            if d:
                qs = qs.filter(Q(serves_all_districts=True) | Q(base_district=d) | Q(districts_served=d))
        if p.get("min_price"):
            qs = qs.filter(starting_price__gte=p["min_price"])
        if p.get("max_price"):
            qs = qs.filter(starting_price__lte=p["max_price"])
        if p.get("out_of_state") == "1":
            qs = qs.filter(accepts_out_of_state=True)
        if p.get("featured") == "1":
            qs = qs.filter(is_featured=True)
        if p.get("min_rating"):
            qs = qs.filter(rating_avg__gte=p["min_rating"])
        if p.get("exclude"):
            qs = qs.exclude(slug=p["exclude"])
        qs = self._filter_available(qs, p)
        ordering = {"price": "starting_price", "rating": "-rating_avg", "experience": "-years_experience"}.get(
            p.get("ordering"), "-reliability_score")
        # Featured artists lead the default order; an explicit sort choice wins.
        keys = [ordering, "-rating_avg", "id"] if p.get("ordering") else ["-is_featured", ordering, "-rating_avg", "id"]
        return qs.distinct().order_by(*keys)

    def _filter_available(self, qs, p):
        day = parse_date(p.get("date", "") or "")
        if not day:
            return qs
        tz = timezone.get_current_timezone()
        t = parse_time(p.get("time", "") or "")
        if t:
            start = datetime.combine(day, t, tzinfo=tz)
            window = DateTimeTZRange(start - timedelta(hours=1), start + timedelta(hours=4), "[)")
        else:
            window = DateTimeTZRange(datetime.combine(day, time(9), tzinfo=tz), datetime.combine(day, time(21), tzinfo=tz), "[)")
        now = timezone.now()
        claims = SlotReservation.objects.filter(is_active=True).filter(~Q(kind="hold") | Q(expires_at__gt=now))
        if t:
            busy = claims.filter(time_range__overlap=window)
        else:
            busy = claims.filter(time_range__contains=window)  # whole day taken
        return qs.exclude(pk__in=busy.values("artist_id")).exclude(
            availability_rules__weekday=day.weekday(),
            availability_rules__start_time__lte=(t or time(9)),
            availability_rules__end_time__gt=(t or time(21)),
        )

    @action(detail=True, methods=["get"])
    def availability(self, request, slug=None):
        artist = get_object_or_404(bookable_artists(), slug=slug)
        start = parse_date(request.query_params.get("from", "")) or timezone.localdate()
        end = parse_date(request.query_params.get("to", "")) or start + timedelta(days=42)
        if (end - start).days > 120:
            end = start + timedelta(days=120)
        tz = timezone.get_current_timezone()
        window = DateTimeTZRange(datetime.combine(start, time(0), tzinfo=tz), datetime.combine(end, time(23, 59), tzinfo=tz))
        now = timezone.now()
        busy = SlotReservation.objects.filter(artist=artist, is_active=True, time_range__overlap=window).filter(
            ~Q(kind="hold") | Q(expires_at__gt=now)).order_by("time_range")
        return Response({
            "busy": [{"start": r.time_range.lower, "end": r.time_range.upper} for r in busy],
            "weekly_unavailability": AvailabilityRuleSerializer(artist.availability_rules.all(), many=True).data,
            "max_bookings_per_day": artist.max_bookings_per_day,
        })


# --------------------------------------------------------------------------- artist self-service

@extend_schema(request=MyProfileSerializer, responses=MyProfileSerializer)
class MyProfileView(APIView):
    permission_classes = [IsArtist]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        profile = getattr(request.user, "artist_profile", None)
        if not profile:
            return Response({"detail": "No profile yet"}, status=status.HTTP_404_NOT_FOUND)
        return Response(MyProfileSerializer(profile).data)

    def post(self, request):
        if hasattr(request.user, "artist_profile"):
            raise DomainError("Your profile already exists.", code="PROFILE_EXISTS")
        s = MyProfileSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        profile = s.save(user=request.user)
        return Response(MyProfileSerializer(profile).data, status=status.HTTP_201_CREATED)

    def patch(self, request):
        profile = get_object_or_404(ArtistProfile, user=request.user)
        s = MyProfileSerializer(profile, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)


@extend_schema(request=VerificationSubmitSerializer, responses=MyProfileSerializer)
class SubmitVerificationView(APIView):
    permission_classes = [HasArtistProfile]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        profile = request.user.artist_profile
        if profile.verification_status in (VerificationStatus.PENDING, VerificationStatus.APPROVED):
            raise DomainError("Your profile is already submitted.", code="ALREADY_SUBMITTED")
        if not profile.packages.filter(is_active=True).exists():
            raise DomainError("Add at least one package before submitting.", code="NO_PACKAGES")
        if not profile.media.exists():
            raise DomainError("Add at least one photo, audio clip or video link.", code="NO_MEDIA")
        s = VerificationSubmitSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        v = s.validated_data
        profile.id_type = v["id_type"]
        profile.id_last4 = v["id_number"].strip()[-4:]
        profile.id_document = v["id_document"]
        for f in ("reference_name", "reference_phone", "audition_link", "payout_upi", "payout_account_name",
                  "payout_account_number", "payout_ifsc"):
            setattr(profile, f, v.get(f, "") or "")
        profile.agreement_version = AGREEMENT_VERSION
        profile.agreement_accepted_at = timezone.now()
        profile.agreement_ip = request.META.get("REMOTE_ADDR")
        profile.listing_consent = True
        profile.verification_status = VerificationStatus.PENDING
        profile.submitted_at = timezone.now()
        profile.save()
        return Response(MyProfileSerializer(profile).data, status=status.HTTP_202_ACCEPTED)


class _OwnedViewSet(viewsets.ModelViewSet):
    permission_classes = [HasArtistProfile]
    model = None

    def get_queryset(self):
        return self.model.objects.filter(artist=self.request.user.artist_profile)

    def perform_create(self, serializer):
        serializer.save(artist=self.request.user.artist_profile)


class MyPackageViewSet(_OwnedViewSet):
    model = Package
    serializer_class = PackageSerializer
    pagination_class = None


class MyRepertoireViewSet(_OwnedViewSet):
    model = RepertoireItem
    serializer_class = RepertoireSerializer
    pagination_class = None


class MyMediaViewSet(_OwnedViewSet):
    model = Media
    serializer_class = MediaSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    pagination_class = None

    def perform_create(self, serializer):
        if self.get_queryset().count() >= 20:
            raise DomainError("You can add up to 20 media items.", code="MEDIA_LIMIT")
        super().perform_create(serializer)


class MyAvailabilityRuleViewSet(_OwnedViewSet):
    model = AvailabilityRule
    serializer_class = AvailabilityRuleSerializer
    pagination_class = None


class BlockSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    start = serializers.DateTimeField()
    end = serializers.DateTimeField()
    note = serializers.CharField(max_length=120, required=False, allow_blank=True)


class MyBlockViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    permission_classes = [HasArtistProfile]
    serializer_class = BlockSerializer
    pagination_class = None

    def get_queryset(self):
        return SlotReservation.objects.filter(artist=self.request.user.artist_profile, kind="block", is_active=True,
                                              time_range__endswith__gte=timezone.now())

    def list(self, request):
        return Response([{"id": r.pk, "start": r.time_range.lower, "end": r.time_range.upper, "note": r.note}
                         for r in self.get_queryset().order_by("time_range")])

    def create(self, request):
        s = BlockSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        r = booking_services.add_block(request.user, s.validated_data["start"], s.validated_data["end"],
                                       s.validated_data.get("note", ""))
        return Response({"id": r.pk, "start": r.time_range.lower, "end": r.time_range.upper, "note": r.note},
                        status=status.HTTP_201_CREATED)

    def destroy(self, request, pk=None):
        r = get_object_or_404(self.get_queryset(), pk=pk)
        r.is_active = False
        r.save(update_fields=["is_active"])
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(responses=OpenApiTypes.OBJECT)
class EarningsView(APIView):
    permission_classes = [HasArtistProfile]

    def get(self, request):
        from apps.payments.models import Payout

        artist = request.user.artist_profile
        payouts = Payout.objects.filter(artist=artist).select_related("booking").order_by("-created_at")[:50]
        penalties = Penalty.objects.filter(artist=artist).select_related("booking").order_by("-created_at")[:50]
        ledger = DepositLedger.objects.filter(artist=artist)[:50]
        return Response({
            "deposit_balance": str(artist.deposit_balance),
            "required_deposit": str(artist.required_deposit()),
            "deposit_required": artist.deposit_required,
            "deposit_ok": artist.deposit_ok(),
            "active_strikes": Strike.active_count(artist),
            "reliability_score": str(artist.reliability_score),
            "payouts": [{"id": p.pk, "booking": p.booking.reference if p.booking else None, "gross": str(p.gross),
                         "commission": str(p.commission), "penalty_deducted": str(p.penalty_deducted),
                         "net": str(p.net), "status": p.status, "paid_at": p.paid_at, "created_at": p.created_at,
                         "notes": p.notes} for p in payouts],
            "penalties": [{"id": p.pk, "booking": p.booking.reference, "reason": p.get_reason_display(),
                           "amount": str(p.amount), "from_deposit": str(p.from_deposit),
                           "outstanding": str(p.outstanding), "status": p.status, "created_at": p.created_at}
                          for p in penalties],
            "deposit_ledger": [{"entry": e.get_entry_display(), "amount": str(e.amount),
                                "balance_after": str(e.balance_after), "reference": e.reference,
                                "created_at": e.created_at} for e in ledger],
        })


@extend_schema(request=None, responses=OpenApiTypes.OBJECT)
class DepositPaymentView(APIView):
    permission_classes = [HasArtistProfile]

    @transaction.atomic
    def post(self, request):
        from apps.payments.gateways import get_gateway
        from apps.payments.api import payment_payload

        artist = ArtistProfile.objects.select_for_update().get(user=request.user)
        due = artist.required_deposit() - artist.deposit_balance
        if due <= 0:
            raise DomainError("Your deposit is already complete.", code="DEPOSIT_COMPLETE")
        existing = Payment.objects.filter(artist=artist, kind=Payment.Kind.DEPOSIT, status=Payment.Status.CREATED,
                                          amount=due).first()
        if not existing:
            gateway = get_gateway()
            order = gateway.create_order(due, receipt=f"DEP-{artist.pk}", notes={"artist": artist.slug, "kind": "deposit"},
                                         customer=request.user)
            existing = Payment.objects.create(artist=artist, payer=request.user, kind=Payment.Kind.DEPOSIT, amount=due,
                                              provider=gateway.name, provider_order_id=order.order_id,
                                              raw=order.client_data())
        return Response(payment_payload(existing), status=status.HTTP_201_CREATED)


class LatestReviewSerializer(ReviewPublicSerializer):
    artist_name = serializers.CharField(source="artist.stage_name")
    artist_slug = serializers.CharField(source="artist.slug")

    class Meta(ReviewPublicSerializer.Meta):
        fields = ReviewPublicSerializer.Meta.fields + ["artist_name", "artist_slug"]


@extend_schema(responses=LatestReviewSerializer(many=True))
class LatestReviewsView(APIView):
    """Recent written reviews from completed bookings, for the home page. Never invented."""

    permission_classes = [AllowAny]

    def get(self, request):
        qs = (Review.objects.filter(is_hidden=False, rating__gte=4).exclude(text="")
              .filter(artist__in=bookable_artists()).select_related("author", "booking", "artist")[:6])
        return Response(LatestReviewSerializer(qs, many=True).data)
