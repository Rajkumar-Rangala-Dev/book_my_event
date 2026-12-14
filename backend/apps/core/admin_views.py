import logging
import mimetypes

from django.conf import settings
from django.contrib import admin
from django.contrib.admin.views.decorators import staff_member_required
from django.core.exceptions import PermissionDenied
from django.http import FileResponse, Http404, HttpResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect

from .ratelimit import client_ip, counter_get, counter_hit, counter_reset, counter_retry_after, hashed
from .storage import private_storage

logger = logging.getLogger("kyc.access")
security_logger = logging.getLogger("admin.security")

KYC_PERMISSION = "accounts.view_kyc_document"


def can_view_private_documents(user) -> bool:
    return bool(user.is_active and user.is_staff and (user.is_superuser or user.has_perm(KYC_PERMISSION)))


@staff_member_required
def private_document(request, name: str):
    """Serve a KYC document to superusers and staff with the "Can open KYC / ID documents" permission.
    Every access, and every refused attempt, is logged."""
    if not can_view_private_documents(request.user):
        logger.warning("KYC document %s refused for staff user %s (no permission)", name, request.user.pk)
        raise PermissionDenied
    if ".." in name or name.startswith("/") or not name.startswith("kyc/"):
        raise Http404
    if not private_storage.exists(name):
        raise Http404
    logger.info("KYC document %s viewed by staff user %s", name, request.user.pk)
    content_type = mimetypes.guess_type(name)[0] or "application/octet-stream"
    response = FileResponse(private_storage.open(name, "rb"), content_type=content_type)
    response["Content-Disposition"] = "inline"
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "no-store"
    return response


def _login_keys(request) -> list[str]:
    from apps.accounts.models import normalize_phone

    raw = (request.POST.get("username") or "").strip()
    username = normalize_phone(raw) or raw.lower()
    return [f"adminlogin:ip:{hashed(client_ip(request))}", f"adminlogin:user:{hashed(username)}"]


@never_cache
@csrf_protect
def rate_limited_admin_login(request, extra_context=None):
    """The admin login view, with failed POSTs limited per client IP and per username
    (ADMIN_LOGIN_MAX_FAILURES within ADMIN_LOGIN_WINDOW seconds)."""
    if request.method != "POST":
        return admin.site.login(request, extra_context)
    keys = _login_keys(request)
    limit = settings.ADMIN_LOGIN_MAX_FAILURES
    blocked = [k for k in keys if counter_get(k) >= limit]
    if blocked:
        wait = max(counter_retry_after(k) for k in blocked)
        security_logger.warning("Admin login blocked after too many failures (%s)", blocked[0].split(":")[1])
        response = HttpResponse(
            f"Too many failed login attempts. Try again in {-(-wait // 60)} minutes.",
            status=429, content_type="text/plain; charset=utf-8",
        )
        response["Retry-After"] = str(wait)
        return response
    response = admin.site.login(request, extra_context)
    if request.user.is_authenticated and request.user.is_staff:
        counter_reset(keys[1])  # the username's own failures; the IP counter keeps running
    else:
        for key in keys:
            counter_hit(key, settings.ADMIN_LOGIN_WINDOW)
    return response
