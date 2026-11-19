from django.contrib import admin
from django.utils import timezone

from apps.core.admin import run_service

from . import services
from .models import Booking, BookingEvent, BookingStatus, CheckIn, Dispute, EventRequest, EventVerification, Order, Quote, Review


class BookingEventInline(admin.TabularInline):
    model = BookingEvent
    extra = 0
    can_delete = False
    readonly_fields = ("created_at", "from_status", "to_status", "actor", "actor_role", "reason", "data")

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = ("reference", "artist", "customer", "event_type", "start_at", "status", "verification_status",
                    "artist_response", "total", "amount_paid")
    list_filter = ("status", "verification_status", "artist_response", "is_out_of_state", "event_type")
    search_fields = ("reference", "artist__stage_name", "customer__phone", "customer__full_name", "venue_name")
    date_hierarchy = "start_at"
    inlines = [BookingEventInline]
    actions = ["confirm_no_show", "reject_no_show", "create_payout"]

    def get_readonly_fields(self, request, obj=None):
        # State and money only change through the booking engine.
        return [f.name for f in Booking._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.action(description="No-show: confirm (refund customer, penalise artist)")
    def confirm_no_show(self, request, queryset):
        run_service(self, request, queryset, lambda b: services.resolve_no_show(b.pk, request.user, True), "No-show confirmed")

    @admin.action(description="No-show: reject (artist attended, complete booking)")
    def reject_no_show(self, request, queryset):
        run_service(self, request, queryset, lambda b: services.resolve_no_show(b.pk, request.user, False), "Completed")

    @admin.action(description="Create payout now (completed/resolved bookings)")
    def create_payout(self, request, queryset):
        from django.db import transaction

        def go(b):
            with transaction.atomic():
                locked = services._lock_booking(b.pk)
                if locked.status not in (BookingStatus.COMPLETED, BookingStatus.RESOLVED):
                    from apps.core.exceptions import DomainError

                    raise DomainError("Booking is not completed.")
                services.payout_for(locked)

        run_service(self, request, queryset, go, "Payouts created")


@admin.register(EventVerification)
class EventVerificationAdmin(admin.ModelAdmin):
    list_display = ("booking", "event_date", "out_of_state", "fast_track", "status", "customer_kyc_ok",
                    "organiser_call_done", "venue_confirmed", "local_contact_confirmed", "deadline")
    list_filter = ("status", "fast_track", "booking__is_out_of_state")
    search_fields = ("booking__reference", "booking__customer__phone")
    readonly_fields = ("booking", "booking_summary", "fast_track", "status", "reviewer", "decided_at")
    fields = ("booking", "booking_summary", "fast_track", "customer_kyc_ok", "organiser_call_done", "venue_confirmed",
              "reference_checked", "travel_confirmed", "local_contact_confirmed", "notes", "status", "reviewer",
              "decided_at")
    actions = ["approve", "reject"]
    ordering = ("booking__verification_deadline",)

    @admin.display(description="Event date")
    def event_date(self, obj):
        return obj.booking.start_at

    @admin.display(boolean=True, description="Out of state")
    def out_of_state(self, obj):
        return obj.booking.is_out_of_state

    @admin.display(description="Deadline")
    def deadline(self, obj):
        d = obj.booking.verification_deadline
        if d and obj.status == "pending" and d < timezone.now():
            return f"OVERDUE {d:%d %b %H:%M}"
        return d

    @admin.display(description="Booking")
    def booking_summary(self, obj):
        b = obj.booking
        return (f"{b.reference} · {b.get_event_type_display()} · {timezone.localtime(b.start_at):%d %b %Y %I:%M %p} · "
                f"{b.venue_name}, {b.venue_address} · Customer {b.customer.full_name} {b.customer.phone} · "
                f"Local contact {b.local_contact_name} {b.local_contact_phone}")

    @admin.action(description="Approve event (checklist must be complete)")
    def approve(self, request, queryset):
        run_service(self, request, queryset, lambda ev: services.approve_event(ev.booking_id, request.user, ev.notes),
                    "Events approved")

    @admin.action(description="Reject event (closes booking and refunds advance)")
    def reject(self, request, queryset):
        run_service(self, request, queryset,
                    lambda ev: services.reject_event(ev.booking_id, request.user, ev.notes or "Could not verify"),
                    "Events rejected")


@admin.register(EventRequest)
class EventRequestAdmin(admin.ModelAdmin):
    list_display = ("id", "customer", "event_type", "start_at", "venue_city", "venue_state_name", "status", "created_at")
    list_filter = ("status", "event_type")
    search_fields = ("customer__phone", "venue_city", "organiser_name", "church_name")
    filter_horizontal = ("preferred_artists",)
    autocomplete_fields = ()
    actions = ["mark_under_verification", "issue_quote", "reject"]

    @admin.action(description="Mark under verification")
    def mark_under_verification(self, request, queryset):
        queryset.filter(status=EventRequest.Status.REQUESTED).update(status=EventRequest.Status.UNDER_VERIFICATION,
                                                                     reviewer=request.user)

    @admin.action(description="Issue quote (set artist, package, travel, stay and venue pin first)")
    def issue_quote(self, request, queryset):
        run_service(self, request, queryset, lambda er: services.issue_event_request_quote(er.pk, request.user),
                    "Quotes issued")

    @admin.action(description="Reject request (uses review notes)")
    def reject(self, request, queryset):
        queryset.update(status=EventRequest.Status.REJECTED, reviewer=request.user)


@admin.register(Dispute)
class DisputeAdmin(admin.ModelAdmin):
    list_display = ("booking", "raised_by", "status", "resolution", "refund_amount", "created_at")
    list_filter = ("status", "resolution")
    readonly_fields = ("booking", "raised_by", "reason", "evidence_links", "status", "resolved_by", "resolved_at")
    fields = readonly_fields + ("resolution", "refund_amount", "apply_penalty", "resolution_notes")
    actions = ["apply_resolution"]

    @admin.action(description="Apply saved resolution (refund / payout / penalty)")
    def apply_resolution(self, request, queryset):
        def go(d):
            from apps.core.exceptions import DomainError

            if not d.resolution:
                raise DomainError("Choose a resolution and save first.")
            services.resolve_dispute(d.pk, request.user, d.resolution, d.refund_amount, d.apply_penalty,
                                     d.resolution_notes)

        run_service(self, request, queryset, go, "Disputes resolved")


@admin.register(Quote)
class QuoteAdmin(admin.ModelAdmin):
    list_display = ("id", "customer", "artist", "start_at", "total", "distance_km", "is_out_of_state", "created_at")
    list_filter = ("is_out_of_state",)

    def get_readonly_fields(self, request, obj=None):
        return [f.name for f in Quote._meta.fields]

    def has_add_permission(self, request):
        return False


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = ("artist", "author", "rating", "is_hidden", "created_at")
    list_filter = ("rating", "is_hidden")
    readonly_fields = ("booking", "author", "artist", "rating", "punctuality", "conduct", "text")


@admin.register(CheckIn)
class CheckInAdmin(admin.ModelAdmin):
    list_display = ("booking", "distance_m", "created_at")
    readonly_fields = ("booking", "lat", "lng", "distance_m", "created_at")


class OrderBookingInline(admin.TabularInline):
    model = Booking
    fields = ("reference", "artist", "status", "artist_response", "verification_status", "total", "amount_paid")
    readonly_fields = fields
    extra = 0
    can_delete = False
    show_change_link = True

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ("reference", "customer", "event_type", "start_at", "payment_plan", "created_at")
    list_filter = ("payment_plan", "event_type")
    search_fields = ("reference", "customer__phone", "venue_name")
    inlines = [OrderBookingInline]

    def get_readonly_fields(self, request, obj=None):
        return [f.name for f in Order._meta.fields]

    def has_add_permission(self, request):
        return False
