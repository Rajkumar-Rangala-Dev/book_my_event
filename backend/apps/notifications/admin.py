from django.contrib import admin

from .models import Notification


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("user", "channel", "template", "status", "is_read", "created_at")
    list_filter = ("channel", "status", "template")
    search_fields = ("user__phone", "title")
    readonly_fields = [f.name for f in Notification._meta.fields]
