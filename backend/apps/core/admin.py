from django.contrib import admin
from django.urls import reverse
from django.utils.html import format_html

from .models import District


@admin.register(District)
class DistrictAdmin(admin.ModelAdmin):
    list_display = ("name", "name_te", "state", "is_active")
    list_filter = ("state", "is_active")
    search_fields = ("name", "name_te")
    prepopulated_fields = {"slug": ("name",)}


def private_link(file_field, label="Open document"):
    if not file_field:
        return "—"
    url = reverse("private-document", args=[file_field.name])
    return format_html('<a href="{}" target="_blank" rel="noopener">{}</a>', url, label)


def run_service(modeladmin, request, queryset, fn, success_label):
    """Run a service per object and report successes and failures in the admin."""
    from django.contrib import messages

    from apps.core.exceptions import DomainError

    ok, failed = 0, []
    for obj in queryset:
        try:
            fn(obj)
            ok += 1
        except DomainError as exc:
            failed.append(f"{obj}: {exc.message}")
    if ok:
        modeladmin.message_user(request, f"{success_label}: {ok}", messages.SUCCESS)
    for msg in failed[:10]:
        modeladmin.message_user(request, msg, messages.ERROR)
