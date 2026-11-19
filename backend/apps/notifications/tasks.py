from celery import shared_task

from .models import Notification
from .services import send_sms


@shared_task(bind=True, max_retries=3, default_retry_delay=60)
def deliver_sms(self, notification_id: int):
    note = Notification.objects.select_related("user").filter(pk=notification_id).first()
    if not note or note.status == Notification.Status.SENT:
        return
    try:
        send_sms(note.user.phone, note.body)
        note.status = Notification.Status.SENT
        note.save(update_fields=["status"])
    except Exception as exc:
        note.status = Notification.Status.FAILED
        note.error = str(exc)[:255]
        note.save(update_fields=["status", "error"])
        raise self.retry(exc=exc)
