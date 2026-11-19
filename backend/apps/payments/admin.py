from django.contrib import admin

from apps.bookings import services
from apps.core.admin import run_service

from .models import Payment, Payout, WebhookEvent


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ("id", "kind", "amount", "status", "provider", "booking", "artist", "created_at")
    list_filter = ("kind", "status", "provider")
    search_fields = ("provider_order_id", "provider_payment_id", "booking__reference")
    actions = ["retry_refund"]

    def get_readonly_fields(self, request, obj=None):
        return [f.name for f in Payment._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.action(description="Retry failed refunds")
    def retry_refund(self, request, queryset):
        from .tasks import process_refund

        run_service(self, request, queryset.filter(kind=Payment.Kind.REFUND, status=Payment.Status.FAILED),
                    lambda p: process_refund(str(p.pk)), "Refunds retried")


@admin.register(Payout)
class PayoutAdmin(admin.ModelAdmin):
    list_display = ("artist", "booking", "gross", "commission", "penalty_deducted", "net", "status", "created_at")
    list_filter = ("status",)
    search_fields = ("artist__stage_name", "booking__reference", "provider_ref")
    readonly_fields = ("artist", "booking", "gross", "commission", "penalty_deducted", "net", "status", "paid_at")
    fields = readonly_fields + ("provider_ref", "notes")
    actions = ["mark_paid"]

    @admin.action(description="Mark as paid (after bank/UPI transfer; set reference first)")
    def mark_paid(self, request, queryset):
        run_service(self, request, queryset, lambda p: services.mark_payout_paid(p.pk, request.user, p.provider_ref),
                    "Payouts marked paid")


@admin.register(WebhookEvent)
class WebhookEventAdmin(admin.ModelAdmin):
    list_display = ("provider", "event_type", "event_id", "processed_at")
    readonly_fields = ("provider", "event_type", "event_id", "payload", "processed_at")
