import logging

import requests
from django.conf import settings
from django.db import transaction

from .models import Notification
from .templates_text import TEMPLATES

logger = logging.getLogger(__name__)


class _SafeDict(dict):
    def __missing__(self, key):
        return ""


def render(template: str, language: str, **ctx) -> tuple[str, str]:
    lang = language if language in TEMPLATES else "en"
    title, body = TEMPLATES[lang].get(template) or TEMPLATES["en"][template]
    return title, body.format_map(_SafeDict(ctx))


def send_sms(phone: str, text: str, *, otp: str | None = None) -> None:
    provider = settings.SMS_PROVIDER
    if provider == "console":
        logger.info("SMS to %s: %s", phone, text)
        return
    if provider == "msg91":
        headers = {"authkey": settings.MSG91_AUTH_KEY, "content-type": "application/json"}
        mobile = phone.lstrip("+")
        if otp is not None:
            resp = requests.post(
                "https://control.msg91.com/api/v5/otp",
                params={"template_id": settings.MSG91_OTP_TEMPLATE_ID, "mobile": mobile, "otp": otp},
                headers=headers, timeout=8,
            )
        else:
            resp = requests.post(
                "https://control.msg91.com/api/v5/flow",
                json={"template_id": settings.MSG91_FLOW_TEMPLATE_ID, "short_url": "0",
                      "recipients": [{"mobiles": mobile, "message": text}]},
                headers=headers, timeout=8,
            )
        resp.raise_for_status()
        return
    raise ValueError(f"Unknown SMS_PROVIDER {provider}")


def notify(user, template: str, *, link: str = "", sms: bool = True, **ctx) -> None:
    """Create an in-app notification and queue an SMS after the current transaction commits."""
    title, body = render(template, user.preferred_language, **ctx)
    Notification.objects.create(user=user, channel=Notification.Channel.IN_APP, template=template,
                                title=title, body=body, link=link, status=Notification.Status.SENT)
    if sms:
        note = Notification.objects.create(user=user, channel=Notification.Channel.SMS, template=template,
                                           title=title, body=body, link=link)
        transaction.on_commit(lambda: _dispatch_sms(note.pk))


def _dispatch_sms(notification_id: int) -> None:
    from .tasks import deliver_sms

    try:
        deliver_sms.delay(notification_id)
    except Exception:  # broker down: deliver inline rather than lose the message
        logger.warning("Celery unavailable, sending SMS inline")
        note = Notification.objects.select_related("user").get(pk=notification_id)
        try:
            send_sms(note.user.phone, note.body)
            note.status = Notification.Status.SENT
        except Exception as exc:
            logger.exception("Inline SMS failed")
            note.status, note.error = Notification.Status.FAILED, str(exc)[:255]
        note.save(update_fields=["status", "error"])
