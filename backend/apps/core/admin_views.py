import logging
import mimetypes

from django.contrib.admin.views.decorators import staff_member_required
from django.http import FileResponse, Http404

from .storage import private_storage

logger = logging.getLogger("kyc.access")


@staff_member_required
def private_document(request, name: str):
    """Serve a KYC document to staff only. Every access is logged."""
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
