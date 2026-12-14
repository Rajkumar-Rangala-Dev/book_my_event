from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from apps.core.admin import private_link, run_service
from apps.notifications.services import notify

from .models import CustomerVerification, PhoneOTP, User, VerificationStatus


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    ordering = ("-date_joined",)
    list_display = ("phone", "full_name", "role", "is_suspended", "is_staff", "date_joined")
    list_filter = ("role", "is_suspended", "is_staff", "is_active")
    search_fields = ("phone", "full_name", "email")
    fieldsets = (
        (None, {"fields": ("phone", "password")}),
        ("Profile", {"fields": ("full_name", "email", "role", "preferred_language")}),
        ("Status", {"fields": ("is_active", "is_suspended", "suspension_reason")}),
        ("Permissions", {"fields": ("is_staff", "is_superuser", "groups", "user_permissions")}),
        ("Dates", {"fields": ("last_login", "date_joined")}),
    )
    add_fieldsets = ((None, {"classes": ("wide",), "fields": ("phone", "role", "password1", "password2")}),)
    actions = ["suspend", "reinstate"]

    @admin.action(description="Suspend selected users")
    def suspend(self, request, queryset):
        queryset.update(is_suspended=True, suspension_reason="Suspended by admin")

    @admin.action(description="Reinstate selected users")
    def reinstate(self, request, queryset):
        queryset.update(is_suspended=False, suspension_reason="")


@admin.register(CustomerVerification)
class CustomerVerificationAdmin(admin.ModelAdmin):
    list_display = ("user", "status", "id_type", "id_last4", "district", "church_name", "updated_at")
    list_filter = ("status", "id_type", "district__state")
    search_fields = ("user__phone", "user__full_name", "church_name", "pastor_name")
    readonly_fields = ("user", "id_type", "id_last4", "document", "address", "district", "city", "church_name",
                       "pastor_name", "pastor_phone", "reviewer", "reviewed_at", "expires_at", "created_at")
    fields = readonly_fields + ("status", "review_notes")
    actions = ["approve", "request_changes", "reject"]

    @admin.display(description="ID document")
    def document(self, obj):
        return private_link(obj.id_document)

    def _done(self, obj):
        notify(obj.user, "verification_result", status=obj.get_status_display(), notes=obj.review_notes, link="/account",
               data={"type": "kyc", "role": "customer"})

    @admin.action(description="Approve KYC")
    def approve(self, request, queryset):
        run_service(self, request, queryset.filter(status=VerificationStatus.PENDING),
                    lambda v: (v.approve(request.user), self._done(v)), "Approved")

    @admin.action(description="Request changes (uses review notes)")
    def request_changes(self, request, queryset):
        run_service(self, request, queryset, lambda v: (v.reject(request.user, v.review_notes or "Please re-submit.",
                                                                 changes_only=True), self._done(v)), "Changes requested")

    @admin.action(description="Reject KYC (uses review notes)")
    def reject(self, request, queryset):
        run_service(self, request, queryset, lambda v: (v.reject(request.user, v.review_notes or "Not approved."),
                                                        self._done(v)), "Rejected")


@admin.register(PhoneOTP)
class PhoneOTPAdmin(admin.ModelAdmin):
    list_display = ("phone", "created_at", "expires_at", "attempts", "consumed_at")
    search_fields = ("phone",)
    readonly_fields = ("phone", "code_hash", "created_at", "expires_at", "attempts", "consumed_at")

    def has_add_permission(self, request):
        return False
