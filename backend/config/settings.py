"""Django settings for Prazio.

All environment-specific values come from environment variables (see .env.example).
"""
from datetime import timedelta
from pathlib import Path

import mimetypes
import sys

import environ
from celery.schedules import crontab

BASE_DIR = Path(__file__).resolve().parent.parent
TESTING = len(sys.argv) > 1 and sys.argv[1] == "test"

env = environ.Env(
    DEBUG=(bool, False),
    ALLOWED_HOSTS=(list, []),
    CORS_ALLOWED_ORIGINS=(list, []),
    CSRF_TRUSTED_ORIGINS=(list, []),
)
environ.Env.read_env(BASE_DIR / ".env")

SECRET_KEY = env("SECRET_KEY")
DEBUG = env("DEBUG")
ALLOWED_HOSTS = env("ALLOWED_HOSTS")
ENVIRONMENT = env("ENVIRONMENT", default="development")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.postgres",
    # third party
    "rest_framework",
    "rest_framework_simplejwt",
    "django_filters",
    "drf_spectacular",
    "corsheaders",
    # local
    "apps.core",
    "apps.policies",
    "apps.accounts",
    "apps.artists",
    "apps.bookings",
    "apps.payments",
    "apps.notifications",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

DATABASES = {"default": env.db("DATABASE_URL")}
DATABASES["default"]["CONN_MAX_AGE"] = env.int("DB_CONN_MAX_AGE", default=60)
DATABASES["default"]["CONN_HEALTH_CHECKS"] = True
# Set to True when DATABASE_URL goes through a transaction-mode pooler such as PgBouncer
# (Neon's "-pooler" host): server-side cursors do not survive across pooled transactions.
DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] = env.bool("DB_DISABLE_SERVER_SIDE_CURSORS", default=False)

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en"
LANGUAGES = [("en", "English"), ("te", "Telugu")]
TIME_ZONE = "Asia/Kolkata"  # display zone; all datetimes are stored in UTC
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
# Slim images have no /etc/mime.types and Python 3.12 does not know these types,
# so media would be served as application/octet-stream (and blocked cross-origin under nosniff).
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("image/avif", ".avif")
MEDIA_ROOT = Path(env("MEDIA_ROOT", default=str(BASE_DIR / "media")))
# KYC and other private documents are stored outside MEDIA_ROOT and never served publicly.
PRIVATE_MEDIA_ROOT = Path(env("PRIVATE_MEDIA_ROOT", default=str(BASE_DIR / "private_media")))

STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
DATA_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 5 * 1024 * 1024

# --- REST framework -------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework_simplejwt.authentication.JWTAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_FILTER_BACKENDS": ["django_filters.rest_framework.DjangoFilterBackend"],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
    "EXCEPTION_HANDLER": "apps.core.exceptions.api_exception_handler",
    # JSON only in production; the browsable API is a development aid.
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"]
    + (["rest_framework.renderers.BrowsableAPIRenderer"] if DEBUG else []),
    # Throttles identify clients with apps.core.ratelimit.client_ip (proxy header, then the hop our proxy added).
    "NUM_PROXIES": env.int("NUM_PROXIES", default=1),
    "DEFAULT_THROTTLE_CLASSES": [
        "apps.core.ratelimit.ClientIPAnonRateThrottle",
        "apps.core.ratelimit.ClientIPUserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": env("THROTTLE_ANON", default="120/min"),
        "user": env("THROTTLE_USER", default="300/min"),
        # Per IP. Generous because mobile carriers share one IP across many users;
        # per-phone limits in apps/accounts/limits.py do the real work.
        "otp_request": env("THROTTLE_OTP", default="30/hour"),
        "otp_verify": env("THROTTLE_OTP_VERIFY", default="60/hour"),
    },
}
# Header set by the edge proxy with the real client IP (Fly.io: Fly-Client-IP). Only trust it behind a proxy
# that overwrites it; set to an empty string to fall back to X-Forwarded-For / REMOTE_ADDR.
CLIENT_IP_HEADER = env("CLIENT_IP_HEADER", default="HTTP_FLY_CLIENT_IP")

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=env.int("JWT_ACCESS_MINUTES", default=30)),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=env.int("JWT_REFRESH_DAYS", default=30)),
    "ROTATE_REFRESH_TOKENS": True,
    "UPDATE_LAST_LOGIN": True,
    "SIGNING_KEY": env("JWT_SIGNING_KEY", default=SECRET_KEY),
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Prazio API",
    "DESCRIPTION": "Booking API for verified Christian singers and musicians in Andhra Pradesh and Telangana.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "COMPONENT_SPLIT_REQUEST": True,
}

CORS_ALLOWED_ORIGINS = env("CORS_ALLOWED_ORIGINS")
CSRF_TRUSTED_ORIGINS = env("CSRF_TRUSTED_ORIGINS")
CORS_ALLOW_HEADERS = [
    "accept",
    "authorization",
    "content-type",
    "idempotency-key",
    "accept-language",
    "x-requested-with",
]

# --- Cache / Celery -------------------------------------------------------
REDIS_URL = env("REDIS_URL", default="redis://localhost:6380/0")
# CACHE_BACKEND: redis (default) | database. "database" stores the cache in the
# django_cache table (run `manage.py createcachetable`) so a deployment can run without Redis.
CACHE_BACKEND = env("CACHE_BACKEND", default="redis")
if CACHE_BACKEND == "database":
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.db.DatabaseCache", "LOCATION": "django_cache"}}
else:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS_URL}}

CELERY_BROKER_URL = REDIS_URL
CELERY_RESULT_BACKEND = None
# Eager mode runs .delay() tasks inline, so no broker is needed. Scheduled (beat) tasks do not run.
CELERY_TASK_ALWAYS_EAGER = env.bool("CELERY_TASK_ALWAYS_EAGER", default=False)

if TESTING:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
    CELERY_TASK_ALWAYS_EAGER = True
    PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    # Tests render admin pages without running collectstatic, so there is no manifest.
    STORAGES["staticfiles"] = {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"}
CELERY_TIMEZONE = "UTC"
CELERY_TASK_ACKS_LATE = True
CELERY_WORKER_PREFETCH_MULTIPLIER = 1
CELERY_BEAT_SCHEDULE = {
    "expire-holds": {"task": "apps.bookings.tasks.expire_holds", "schedule": 60.0},
    "expire-pending": {"task": "apps.bookings.tasks.expire_pending", "schedule": 300.0},
    "enforce-balance-deadline": {"task": "apps.bookings.tasks.enforce_balance_deadline", "schedule": 900.0},
    "send-reminders": {"task": "apps.bookings.tasks.send_event_reminders", "schedule": 900.0},
    "no-checkin-alerts": {"task": "apps.bookings.tasks.no_checkin_alerts", "schedule": 300.0},
    "auto-complete": {"task": "apps.bookings.tasks.auto_complete", "schedule": crontab(minute=5)},
    "create-payouts": {"task": "apps.bookings.tasks.create_payouts", "schedule": crontab(hour=4, minute=30)},
    "deposit-enforcement": {"task": "apps.artists.tasks.enforce_deposit_phase", "schedule": crontab(hour=3, minute=0)},
}

# --- Integrations ---------------------------------------------------------
PAYMENT_PROVIDER = "fake" if TESTING else env("PAYMENT_PROVIDER", default="fake")  # fake | razorpay | cashfree
# Cashfree Payment Gateway. CASHFREE_ENV: sandbox (test keys) | production (live keys).
CASHFREE_APP_ID = env("CASHFREE_APP_ID", default="")
CASHFREE_SECRET_KEY = env("CASHFREE_SECRET_KEY", default="")
CASHFREE_ENV = env("CASHFREE_ENV", default="sandbox")
CASHFREE_API_VERSION = env("CASHFREE_API_VERSION", default="2025-01-01")
# Optional: where Cashfree sends the customer back after redirect-based methods. "{order_id}" is replaced.
CASHFREE_RETURN_URL = env("CASHFREE_RETURN_URL", default="")
RAZORPAY_KEY_ID = env("RAZORPAY_KEY_ID", default="")
RAZORPAY_KEY_SECRET = env("RAZORPAY_KEY_SECRET", default="")
RAZORPAY_WEBHOOK_SECRET = env("RAZORPAY_WEBHOOK_SECRET", default="")

MAPS_PROVIDER = env("MAPS_PROVIDER", default="haversine")  # haversine | google
GOOGLE_MAPS_API_KEY = env("GOOGLE_MAPS_API_KEY", default="")

SMS_PROVIDER = env("SMS_PROVIDER", default="console")  # console | msg91
MSG91_AUTH_KEY = env("MSG91_AUTH_KEY", default="")
MSG91_SENDER_ID = env("MSG91_SENDER_ID", default="")
MSG91_OTP_TEMPLATE_ID = env("MSG91_OTP_TEMPLATE_ID", default="")
MSG91_FLOW_TEMPLATE_ID = env("MSG91_FLOW_TEMPLATE_ID", default="")

EMAIL_BACKEND = env("EMAIL_BACKEND", default="django.core.mail.backends.console.EmailBackend")
EMAIL_HOST = env("EMAIL_HOST", default="")
EMAIL_PORT = env.int("EMAIL_PORT", default=587)
EMAIL_HOST_USER = env("EMAIL_HOST_USER", default="")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", default="")
EMAIL_USE_TLS = env.bool("EMAIL_USE_TLS", default=True)
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="Prazio <no-reply@prazio.example>")

FRONTEND_URL = env("FRONTEND_URL", default="http://localhost:3000")
# Path of the Django admin (and its private-document links), e.g. "ops-7f3k/". Change it to keep scanners off it.
ADMIN_URL = (env("ADMIN_URL", default="admin/").strip("/") or "admin") + "/"
# Failed admin logins allowed per IP and per username within ADMIN_LOGIN_WINDOW seconds.
ADMIN_LOGIN_MAX_FAILURES = env.int("ADMIN_LOGIN_MAX_FAILURES", default=10)
ADMIN_LOGIN_WINDOW = env.int("ADMIN_LOGIN_WINDOW", default=15 * 60)
# Only for local development: return the OTP in the API response so it can be tested without SMS.
OTP_DEBUG_ECHO = env.bool("OTP_DEBUG_ECHO", default=False) and DEBUG

# --- Security (production) ------------------------------------------------
# Trust X-Forwarded-Proto from the TLS-terminating proxy, so absolute URLs (media links) use https.
# Always on in production; set BEHIND_TLS_PROXY=True for a DEBUG demo behind a proxy (e.g. Fly.io).
if not DEBUG or env.bool("BEHIND_TLS_PROXY", default=False):
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
if not DEBUG:
    SECURE_SSL_REDIRECT = env.bool("SECURE_SSL_REDIRECT", default=True)
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = env.int("SECURE_HSTS_SECONDS", default=31536000)
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SECURE_REFERRER_POLICY = "same-origin"
    X_FRAME_OPTIONS = "DENY"

SENTRY_DSN = env("SENTRY_DSN", default="")
if SENTRY_DSN:
    import sentry_sdk

    # No frame locals: they can hold OTP codes, phone numbers and SMS text.
    sentry_sdk.init(dsn=SENTRY_DSN, environment=ENVIRONMENT, traces_sample_rate=0.1, send_default_pii=False,
                    include_local_variables=False)

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"plain": {"format": "%(asctime)s %(levelname)s %(name)s %(message)s"}},
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "plain"}},
    "root": {"handlers": ["console"], "level": env("LOG_LEVEL", default="INFO")},
    "loggers": {"django.db.backends": {"level": "WARNING"}},
}
