from django.conf import settings
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from apps.core.exceptions import DomainError
from apps.core.models import District
from apps.core.ratelimit import ClientIPScopedRateThrottle
from apps.notifications.services import render, send_sms

from . import limits
from .models import CustomerVerification, IdType, PhoneOTP, User, VerificationStatus, normalize_phone

ALLOWED_DOC_TYPES = {"pdf", "jpg", "jpeg", "png", "webp"}
MAX_DOC_BYTES = 5 * 1024 * 1024


class UserSerializer(serializers.ModelSerializer):
    is_verified_customer = serializers.BooleanField(read_only=True)
    kyc_status = serializers.SerializerMethodField()
    has_artist_profile = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "phone", "full_name", "email", "role", "preferred_language", "is_verified_customer",
                  "kyc_status", "has_artist_profile", "is_suspended"]
        read_only_fields = ["id", "phone", "role", "is_suspended"]

    def get_kyc_status(self, obj):
        v = getattr(obj, "customer_verification", None)
        return v.status if v else VerificationStatus.NOT_SUBMITTED

    def get_has_artist_profile(self, obj):
        return hasattr(obj, "artist_profile")


class OTPRequestInput(serializers.Serializer):
    phone = serializers.CharField(max_length=20)


class OTPVerifyInput(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    code = serializers.CharField(max_length=6, min_length=6)
    role = serializers.ChoiceField(choices=[User.Role.CUSTOMER, User.Role.ARTIST], required=False)
    full_name = serializers.CharField(max_length=120, required=False, allow_blank=True)
    preferred_language = serializers.ChoiceField(choices=["en", "te"], required=False)


def tokens_for(user):
    refresh = RefreshToken.for_user(user)
    refresh["role"] = user.role
    return {"access": str(refresh.access_token), "refresh": str(refresh)}


@extend_schema(request=OTPRequestInput, responses=OpenApiTypes.OBJECT)
class OTPRequestView(APIView):
    """Send a login code. Errors with HTTP 429 carry `error.details.retry_after` (seconds) and a Retry-After header:
    OTP_COOLDOWN (60 s between codes), OTP_LIMIT (5 per hour / 10 per day per phone), THROTTLED (per IP)."""

    permission_classes = [AllowAny]
    authentication_classes: list = []
    throttle_classes = [ClientIPScopedRateThrottle]
    throttle_scope = "otp_request"

    def post(self, request):
        data = OTPRequestInput(data=request.data)
        data.is_valid(raise_exception=True)
        phone = normalize_phone(data.validated_data["phone"])
        if not phone.startswith("+91") or len(phone) != 13 or phone[3] not in "6789":
            raise DomainError("Enter a valid 10-digit Indian mobile number.", code="INVALID_PHONE")
        limits.check_and_record_request(phone)
        _, code = PhoneOTP.issue(phone)
        lang = request.headers.get("Accept-Language", "en")[:2]
        _, text = render("otp", lang, code=code)
        send_sms(phone, text, otp=code)
        body = {"phone": phone, "expires_in": PhoneOTP.TTL_MINUTES * 60}
        if settings.OTP_DEBUG_ECHO:
            body["debug_code"] = code
        return Response(body, status=status.HTTP_202_ACCEPTED)


@extend_schema(request=OTPVerifyInput, responses=OpenApiTypes.OBJECT)
class OTPVerifyView(APIView):
    """Exchange a code for JWT tokens. After 10 wrong codes in an hour the phone is locked for 30 minutes
    (HTTP 429, code OTP_LOCKED, `error.details.retry_after` in seconds)."""

    permission_classes = [AllowAny]
    authentication_classes: list = []
    throttle_classes = [ClientIPScopedRateThrottle]
    throttle_scope = "otp_verify"

    def post(self, request):
        # Not wrapped in a transaction: failed attempts must be saved even when we return an error.
        data = OTPVerifyInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        phone = normalize_phone(v["phone"])
        limits.check_verify_allowed(phone)
        otp = PhoneOTP.objects.filter(phone=phone, consumed_at__isnull=True).first()
        if not otp or not otp.verify(v["code"]):
            limits.record_verify_failure(phone)
            raise DomainError("The code is wrong or has expired. Request a new code.", code="INVALID_OTP")
        limits.record_verify_success(phone)
        user = User.objects.filter(phone=phone).first()
        created = False
        if user is None:
            user = User.objects.create_user(
                phone, role=v.get("role", User.Role.CUSTOMER), full_name=v.get("full_name", ""),
                preferred_language=v.get("preferred_language", "en"),
            )
            created = True
        if not user.is_active:
            raise DomainError("This account is disabled.", code="ACCOUNT_DISABLED")
        return Response({"user": UserSerializer(user).data, "created": created, **tokens_for(user)})


@extend_schema(request=UserSerializer, responses=UserSerializer)
class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        s = UserSerializer(request.user, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)


class KYCSerializer(serializers.ModelSerializer):
    id_number = serializers.CharField(write_only=True, min_length=4, max_length=20)
    id_document = serializers.FileField(write_only=True)
    district = serializers.PrimaryKeyRelatedField(queryset=District.objects.filter(is_active=True), required=False,
                                                  allow_null=True)
    has_document = serializers.SerializerMethodField()

    class Meta:
        model = CustomerVerification
        fields = ["status", "id_type", "id_number", "id_last4", "id_document", "has_document", "address", "district",
                  "city", "church_name", "pastor_name", "pastor_phone", "review_notes", "expires_at"]
        read_only_fields = ["status", "id_last4", "review_notes", "expires_at"]
        extra_kwargs = {"id_type": {"required": True}, "address": {"required": True}}

    def get_has_document(self, obj):
        return bool(obj.id_document)

    def validate_id_type(self, value):
        if value not in IdType.values:
            raise serializers.ValidationError("Unsupported ID type.")
        return value

    def validate_id_document(self, f):
        ext = f.name.rsplit(".", 1)[-1].lower()
        if ext not in ALLOWED_DOC_TYPES:
            raise serializers.ValidationError("Upload a PDF, JPG, PNG or WEBP file.")
        if f.size > MAX_DOC_BYTES:
            raise serializers.ValidationError("File must be 5 MB or smaller.")
        return f


@extend_schema(request=KYCSerializer, responses=KYCSerializer)
class KYCView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        v = getattr(request.user, "customer_verification", None)
        if not v:
            return Response({"status": VerificationStatus.NOT_SUBMITTED})
        return Response(KYCSerializer(v).data)

    def post(self, request):
        v, _ = CustomerVerification.objects.get_or_create(user=request.user)
        if v.is_valid:
            raise DomainError("You are already verified.", code="ALREADY_VERIFIED")
        s = KYCSerializer(v, data=request.data)
        s.is_valid(raise_exception=True)
        id_number = s.validated_data.pop("id_number")
        s.save(id_last4=id_number.strip()[-4:], status=VerificationStatus.PENDING)
        return Response(KYCSerializer(v).data, status=status.HTTP_201_CREATED)
