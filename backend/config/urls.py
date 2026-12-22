from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.authentication import SessionAuthentication
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.views import TokenRefreshView

from apps.accounts.api import KYCView, MeView, OTPRequestView, OTPVerifyView
from apps.artists import api as artists_api
from apps.bookings import api as bookings_api
from apps.core.api import HealthView, MetaView
from apps.core.admin_views import private_document, rate_limited_admin_login
from apps.core.permissions import IsDebugOrStaff
from apps.payments import api as payments_api

DOCS_ACCESS = {"permission_classes": [IsDebugOrStaff],
               "authentication_classes": [JWTAuthentication, SessionAuthentication]}

# Accept URLs with or without a trailing slash so web and mobile clients can use either.
router = DefaultRouter()
router.trailing_slash = "/?"
router.register("artists", artists_api.ArtistViewSet, basename="artist")
router.register("bookings", bookings_api.BookingViewSet, basename="booking")
router.register("event-requests", bookings_api.EventRequestViewSet, basename="event-request")
router.register("orders", bookings_api.OrderViewSet, basename="order")
router.register("notifications", bookings_api.NotificationViewSet, basename="notification")
router.register("artist/packages", artists_api.MyPackageViewSet, basename="my-package")
router.register("artist/repertoire", artists_api.MyRepertoireViewSet, basename="my-repertoire")
router.register("artist/media", artists_api.MyMediaViewSet, basename="my-media")
router.register("artist/availability-rules", artists_api.MyAvailabilityRuleViewSet, basename="my-rule")
router.register("artist/blocks", artists_api.MyBlockViewSet, basename="my-block")

api_v1 = [
    path("health", HealthView.as_view()),
    path("meta", MetaView.as_view()),
    path("auth/otp/request", OTPRequestView.as_view()),
    path("auth/otp/verify", OTPVerifyView.as_view()),
    path("auth/token/refresh", TokenRefreshView.as_view()),
    path("me", MeView.as_view()),
    path("me/kyc", KYCView.as_view()),
    path("quotes", bookings_api.QuoteView.as_view()),
    path("reviews/latest", artists_api.LatestReviewsView.as_view()),
    path("artist/profile", artists_api.MyProfileView.as_view()),
    path("artist/verification", artists_api.SubmitVerificationView.as_view()),
    path("artist/earnings", artists_api.EarningsView.as_view()),
    path("artist/deposit/pay", artists_api.DepositPaymentView.as_view()),
    path("payments/<uuid:payment_id>/verify", payments_api.VerifyPaymentView.as_view()),
    path("payments/<uuid:payment_id>/simulate", payments_api.SimulatePaymentView.as_view()),
    path("webhooks/razorpay", payments_api.RazorpayWebhookView.as_view()),
    path("webhooks/cashfree", payments_api.CashfreeWebhookView.as_view()),
    # Docs: open when DEBUG, otherwise staff only (JWT, or the admin session cookie when opened in a browser).
    path("schema", SpectacularAPIView.as_view(**DOCS_ACCESS), name="schema"),
    path("docs", SpectacularSwaggerView.as_view(url_name="schema", **DOCS_ACCESS)),
    path("", include(router.urls)),
]

admin.site.site_header = "Prazio · Admin"
admin.site.site_title = "Prazio"
admin.site.index_title = "Verification and operations"

ADMIN_URL = settings.ADMIN_URL  # "admin/" unless ADMIN_URL is set

urlpatterns = [
    path(f"{ADMIN_URL}private/<path:name>", private_document, name="private-document"),
    # Same path as the admin's own login URL, so reverse("admin:login") and redirects land here.
    path(f"{ADMIN_URL}login/", rate_limited_admin_login),
    path(ADMIN_URL, admin.site.urls),
    path("api/v1/", include(api_v1)),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
