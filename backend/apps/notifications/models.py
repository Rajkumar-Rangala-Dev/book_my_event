from django.conf import settings
from django.db import models


class Notification(models.Model):
    class Channel(models.TextChoices):
        IN_APP = "in_app", "In-app"
        SMS = "sms", "SMS"
        EMAIL = "email", "Email"

    class Status(models.TextChoices):
        QUEUED = "queued", "Queued"
        SENT = "sent", "Sent"
        FAILED = "failed", "Failed"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications")
    channel = models.CharField(max_length=8, choices=Channel.choices)
    template = models.CharField(max_length=50)
    title = models.CharField(max_length=150)
    body = models.TextField()
    link = models.CharField(max_length=200, blank=True, help_text="Website path, e.g. /artist/bookings/<id>")
    data = models.JSONField(default=dict, blank=True,
                            help_text='Structured target for mobile apps, e.g. {"type": "booking", "id": "...", "role": "artist"}')
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.QUEUED)
    is_read = models.BooleanField(default=False)
    error = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["user", "channel", "is_read"])]
