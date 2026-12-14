import logging

import requests
from django.conf import settings
from django.db import transaction

from apps.core.privacy import mask_phone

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


class SMSError(Exception):
    """Provider failure. The message never contains the phone number, the OTP or the SMS text."""


def send_sms(phone: str, text: str, *, otp: str | None = None) -> None:
    # Never log `otp` or `text` of an OTP message, and only log masked phone numbers.
    provider = settings.SMS_PROVIDER
    if provider == "console":
        if otp is not None:
            logger.info("SMS (login code) to %s", mask_phone(phone))
        elif settings.DEBUG:
            logger.info("SMS to %s: %s", mask_phone(phone), text)
        else:
            logger.info("SMS to %s (%d characters)", mask_phone(phone), len(text))
        return
    if provider == "msg91":
        headers = {"authkey": settings.MSG91_AUTH_KEY, "content-type": "application/json"}
        mobile = phone.lstrip("+")
        try:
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
        except requests.RequestException as exc:
            # requests' messages include the URL, whose query string holds the mobile number and the OTP.
            raise SMSError(f"MSG91 request failed ({type(exc).__name__}) for {mask_phone(phone)}") from None
        if resp.status_code >= 400:
            raise SMSError(f"MSG91 returned HTTP {resp.status_code} for {mask_phone(phone)}")
        return
    raise ValueError(f"Unknown SMS_PROVIDER {provider}")


def notify(user, template: str, *, link: str = "", data: dict | None = None, sms: bool = True, **ctx) -> None:
    """Create an in-app notification and queue an SMS after the current transaction commits.

    `link` is the website path; `data` is the same target in structured form for mobile apps,
    e.g. {"type": "booking", "id": "<uuid>", "role": "artist"}.
    """
    title, body = render(template, user.preferred_language, **ctx)
    data = data or {}
    Notification.objects.create(user=user, channel=Notification.Channel.IN_APP, template=template,
                                title=title, body=body, link=link, data=data, status=Notification.Status.SENT)
    if sms:
        note = Notification.objects.create(user=user, channel=Notification.Channel.SMS, template=template,
                                           title=title, body=body, link=link, data=data)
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
            logger.exception("Inline SMS failed for notification %s", notification_id)
            note.status, note.error = Notification.Status.FAILED, str(exc)[:255]
        note.save(update_fields=["status", "error"])
