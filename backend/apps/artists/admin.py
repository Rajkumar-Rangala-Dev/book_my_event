from decimal import Decimal

from django.contrib import admin, messages
from django.db import transaction

from apps.accounts.models import VerificationStatus
from apps.core.admin import private_link, run_service
from apps.notifications.services import notify

from .models import (
    ArtistProfile, AvailabilityRule, DepositLedger, Media, Package, Penalty, RepertoireItem, Strike,
)


class PackageInline(admin.TabularInline):
    model = Package
    extra = 0


class MediaInline(admin.TabularInline):
    model = Media
    extra = 0


class RepertoireInline(admin.TabularInline):
    model = RepertoireItem
    extra = 0


class RuleInline(admin.TabularInline):
    model = AvailabilityRule
    extra = 0


@admin.register(ArtistProfile)
class ArtistProfileAdmin(admin.ModelAdmin):
    list_display = ("stage_name", "category", "base_city", "base_district", "verification_status", "reliability_score",
                    "deposit_balance", "deposit_required", "is_listed", "submitted_at")
    list_filter = ("verification_status", "is_featured", "category", "base_district__state", "deposit_required",
                   "accepts_out_of_state")
    search_fields = ("stage_name", "user__phone", "base_city", "home_church")
    readonly_fields = ("user", "slug", "id_type", "id_last4", "document", "agreement_version", "agreement_accepted_at",
                       "agreement_ip", "listing_consent", "submitted_at", "verified_at", "reverify_due_at", "reviewer",
                       "reliability_score", "deposit_balance", "rating_avg", "rating_count", "completed_bookings")
    fieldsets = (
        ("Profile", {"fields": ("user", "stage_name", "slug", "category", "tagline", "bio", "languages", "event_types",
                                "group_size", "home_church", "years_experience", "equipment_provided", "photo")}),
        ("Career highlights", {"fields": ("biggest_event", "biggest_audience", "performed_with", "achievements")}),
        ("Location and travel", {"fields": ("base_city", "base_district", "base_lat", "base_lng", "serves_all_districts",
                                            "districts_served", "accepts_out_of_state", "per_km_rate",
                                            "buffer_minutes", "max_bookings_per_day")}),
        ("Verification", {"fields": ("verification_status", "id_type", "id_last4", "document", "reference_name",
                                     "reference_phone", "audition_link", "review_notes", "submitted_at",
                                     "verified_at", "reverify_due_at", "reviewer")}),
        ("Agreement and consent", {"fields": ("agreement_version", "agreement_accepted_at", "agreement_ip",
                                              "listing_consent", "is_listed", "is_featured")}),
        ("Payouts", {"fields": ("payout_upi", "payout_account_name", "payout_account_number", "payout_ifsc")}),
        ("Reliability and deposit", {"fields": ("reliability_score", "deposit_required", "deposit_balance",
                                                "rating_avg", "rating_count", "completed_bookings")}),
    )
    filter_horizontal = ("districts_served",)
    inlines = [PackageInline, MediaInline, RepertoireInline, RuleInline]
    actions = ["approve", "request_changes", "reject", "require_deposit"]

    @admin.display(description="ID document")
    def document(self, obj):
        return private_link(obj.id_document)

    def _notify(self, a):
        notify(a.user, "verification_result", status=a.get_verification_status_display(), notes=a.review_notes,
               link="/artist", data={"type": "artist_verification", "role": "artist"})

    @admin.action(description="Approve and publish (after KYC, references and audition)")
    def approve(self, request, queryset):
        def go(a):
            from apps.core.exceptions import DomainError

            if not (a.listing_consent and a.agreement_accepted_at):
                raise DomainError("Artist has not accepted the agreement and listing consent.")
            if not a.id_document:
                raise DomainError("No ID document uploaded.")
            a.mark_approved(request.user, a.review_notes)
            self._notify(a)

        run_service(self, request, queryset, go, "Approved")

    @admin.action(description="Request changes (uses review notes)")
    def request_changes(self, request, queryset):
        def go(a):
            a.verification_status = VerificationStatus.CHANGES_REQUESTED
            a.reviewer = request.user
            a.save()
            self._notify(a)

        run_service(self, request, queryset, go, "Changes requested")

    @admin.action(description="Reject (uses review notes)")
    def reject(self, request, queryset):
        def go(a):
            a.verification_status = VerificationStatus.REJECTED
            a.reviewer = request.user
            a.save()
            self._notify(a)

        run_service(self, request, queryset, go, "Rejected")

    @admin.action(description="Require security deposit (Phase A group)")
    def require_deposit(self, request, queryset):
        n = queryset.update(deposit_required=True)
        self.message_user(request, f"Deposit now required for {n} artists.", messages.SUCCESS)


@admin.register(Penalty)
class PenaltyAdmin(admin.ModelAdmin):
    list_display = ("artist", "booking", "reason", "amount", "from_deposit", "outstanding", "status", "created_at")
    list_filter = ("reason", "status")
    search_fields = ("artist__stage_name", "booking__reference")
    readonly_fields = ("artist", "booking", "reason", "amount", "from_deposit", "outstanding", "status")
    fields = readonly_fields + ("waived_reason",)
    actions = ["waive"]

    @admin.action(description="Waive penalty (medical / force majeure, uses waived reason)")
    def waive(self, request, queryset):
        with transaction.atomic():
            for p in queryset.select_for_update().filter(status=Penalty.Status.APPLIED):
                artist = ArtistProfile.objects.select_for_update().get(pk=p.artist_id)
                if p.from_deposit > 0:
                    artist.deposit_balance += p.from_deposit
                    artist.save(update_fields=["deposit_balance"])
                    DepositLedger.objects.create(artist=artist, entry=DepositLedger.Entry.ADJUSTMENT,
                                                 amount=p.from_deposit, balance_after=artist.deposit_balance,
                                                 reference=f"Waived penalty {p.booking.reference}")
                p.status, p.outstanding = Penalty.Status.WAIVED, Decimal("0")
                p.waived_reason = p.waived_reason or "Waived by admin"
                p.save()
                Strike.objects.filter(artist=artist, booking=p.booking).update(is_void=True)
        self.message_user(request, "Penalties waived and strikes voided.", messages.SUCCESS)


@admin.register(Strike)
class StrikeAdmin(admin.ModelAdmin):
    list_display = ("artist", "booking", "reason", "created_at", "expires_at", "is_void")
    list_filter = ("is_void",)


@admin.register(DepositLedger)
class DepositLedgerAdmin(admin.ModelAdmin):
    list_display = ("artist", "entry", "amount", "balance_after", "reference", "created_at")
    list_filter = ("entry",)
    search_fields = ("artist__stage_name", "reference")

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
