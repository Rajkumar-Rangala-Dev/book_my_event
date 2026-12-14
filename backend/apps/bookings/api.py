from decimal import Decimal

from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.artists.api import bookable_artists
from apps.artists.models import Package
from apps.core.exceptions import DomainError, NotAllowed
from apps.core.idempotency import idempotent
from apps.core.models import District, EventType
from apps.core.permissions import IsCustomer
from apps.notifications.models import Notification
from apps.payments.api import payment_payload

from . import orders, services
from .models import Booking, BookingStatus, EventRequest, Order, Quote

CONTACT_VISIBLE = {
    BookingStatus.CONFIRMED, BookingStatus.FULLY_PAID, BookingStatus.IN_PROGRESS, BookingStatus.COMPLETED,
    BookingStatus.NO_SHOW_REPORTED, BookingStatus.DISPUTED,
}


class QuoteInput(serializers.Serializer):
    artist = serializers.SlugField()
    package = serializers.IntegerField()
    event_type = serializers.ChoiceField(choices=EventType.choices)
    start_at = serializers.DateTimeField()
    venue_name = serializers.CharField(max_length=150)
    venue_address = serializers.CharField(max_length=500)
    venue_district = serializers.PrimaryKeyRelatedField(queryset=District.objects.filter(is_active=True))
    venue_lat = serializers.DecimalField(max_digits=9, decimal_places=6, min_value=Decimal("5"), max_value=Decimal("38"))
    venue_lng = serializers.DecimalField(max_digits=9, decimal_places=6, min_value=Decimal("67"), max_value=Decimal("98"))


class QuoteSerializer(serializers.ModelSerializer):
    artist_slug = serializers.CharField(source="artist.slug")
    artist_name = serializers.CharField(source="artist.stage_name")
    package_name = serializers.CharField(source="package.name")
    used = serializers.SerializerMethodField()

    class Meta:
        model = Quote
        fields = ["id", "artist_slug", "artist_name", "package", "package_name", "event_type", "start_at", "end_at",
                  "venue_name", "venue_address", "venue_district", "venue_state", "venue_lat", "venue_lng",
                  "is_out_of_state", "distance_km", "travel_minutes", "distance_source", "per_km_rate",
                  "package_price", "travel_charge", "stay_charge", "service_fee", "total", "advance_amount",
                  "balance_amount", "expires_at", "used"]

    def get_used(self, obj):
        return Booking.objects.filter(quote=obj).exists()


@extend_schema(request=QuoteInput, responses=QuoteSerializer)
class QuoteView(APIView):
    permission_classes = [IsCustomer]

    def post(self, request):
        s = QuoteInput(data=request.data)
        s.is_valid(raise_exception=True)
        v = s.validated_data
        artist = get_object_or_404(bookable_artists(), slug=v["artist"])
        package = get_object_or_404(Package, pk=v["package"], artist=artist)
        district = v["venue_district"]
        quote = services.create_quote(
            request.user, artist, package, event_type=v["event_type"], start_at=v["start_at"],
            venue_name=v["venue_name"], venue_address=v["venue_address"], venue_state=district.state,
            venue_district=district, venue_lat=v["venue_lat"], venue_lng=v["venue_lng"],
        )
        return Response(QuoteSerializer(quote).data, status=status.HTTP_201_CREATED)


class BookingSerializer(serializers.ModelSerializer):
    artist = serializers.SerializerMethodField()
    customer = serializers.SerializerMethodField()
    timeline = serializers.SerializerMethodField()
    payments = serializers.SerializerMethodField()
    amount_due = serializers.SerializerMethodField()
    status_label = serializers.CharField(source="get_status_display")
    event_type_label = serializers.CharField(source="get_event_type_display")
    district_name = serializers.CharField(source="venue_district.name", default=None)
    local_contact = serializers.SerializerMethodField()
    has_review = serializers.SerializerMethodField()
    open_dispute = serializers.SerializerMethodField()
    order = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = [
            "id", "reference", "status", "status_label", "verification_status", "artist_response", "event_type",
            "event_type_label", "package_name", "start_at", "end_at", "venue_name", "venue_address", "district_name",
            "venue_state", "venue_lat", "venue_lng", "is_out_of_state", "audience_size", "notes", "local_contact",
            "hold_expires_at", "artist_deadline", "verification_deadline", "balance_due_at", "confirmed_at",
            "checked_in_at", "completed_at", "package_price", "travel_charge", "stay_charge", "service_fee", "total",
            "advance_amount", "balance_amount", "amount_paid", "amount_refunded", "cancellation_fee", "amount_due",
            "cancellation_reason", "close_reason", "artist", "customer", "timeline", "payments", "has_review",
            "open_dispute", "order", "created_at",
        ]

    def _viewer(self):
        return self.context["request"].user

    def get_artist(self, b):
        data = {"slug": b.artist.slug, "stage_name": b.artist.stage_name, "category": b.artist.get_category_display(),
                "photo": b.artist.photo.url if b.artist.photo else None, "reliability_score": str(b.artist.reliability_score)}
        if b.status in CONTACT_VISIBLE:
            data["phone"] = b.artist.user.phone
        return data

    def get_customer(self, b):
        data = {"name": b.customer.full_name or "Customer", "verified": b.customer.is_verified_customer}
        if b.status in CONTACT_VISIBLE and self._viewer().pk != b.customer_id:
            data["phone"] = b.customer.phone
        return data

    def get_local_contact(self, b):
        if self._viewer().pk == b.customer_id or b.status in CONTACT_VISIBLE:
            return {"name": b.local_contact_name, "phone": b.local_contact_phone}
        return {"name": b.local_contact_name, "phone": None}

    def get_timeline(self, b):
        return [{"to": e.to_status, "from": e.from_status, "reason": e.reason, "actor": e.actor_role, "at": e.created_at}
                for e in b.events.all()]

    def get_payments(self, b):
        if self._viewer().pk != b.customer_id:
            return []
        pays = list(b.payments.all())
        if b.order_id:
            pays += [p for p in b.order.payments.all() if p.status in ("paid", "refunded")]
        return [{"id": str(p.id), "kind": p.kind, "amount": str(p.amount), "status": p.status, "created_at": p.created_at,
                 "order": bool(p.order_id)} for p in sorted(pays, key=lambda p: p.created_at)]

    def get_order(self, b):
        return {"id": str(b.order_id), "reference": b.order.reference, "plan": b.order.payment_plan} if b.order_id else None

    def get_amount_due(self, b):
        if b.status == BookingStatus.HELD:
            return str(b.advance_amount)
        if b.status == BookingStatus.CONFIRMED:
            return str(max(Decimal("0"), b.total - (b.amount_paid - b.amount_refunded)))
        return "0"

    def get_has_review(self, b):
        return b.reviews.filter(author=self._viewer()).exists()

    def get_open_dispute(self, b):
        return b.disputes.filter(status="open").exists()


class BookingCreateInput(serializers.Serializer):
    quote_id = serializers.UUIDField()
    local_contact_name = serializers.CharField(max_length=120)
    local_contact_phone = serializers.RegexField(r"^\+?\d{10,13}$")
    notes = serializers.CharField(max_length=4000, required=False, allow_blank=True)
    audience_size = serializers.IntegerField(min_value=1, max_value=100000, required=False)


class ReasonInput(serializers.Serializer):
    reason = serializers.CharField(max_length=255, required=False, allow_blank=True)


class BookingViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = BookingSerializer

    def get_queryset(self):
        u = self.request.user
        qs = Booking.objects.select_related("artist__user", "customer__customer_verification", "venue_district")
        qs = qs.prefetch_related("events", "payments")
        if u.role == "artist" and hasattr(u, "artist_profile"):
            qs = qs.filter(artist=u.artist_profile).exclude(status__in=[BookingStatus.HELD, BookingStatus.EXPIRED])
        else:
            qs = qs.filter(customer=u)
        if self.request.query_params.get("status"):
            qs = qs.filter(status__in=self.request.query_params["status"].split(","))
        when = self.request.query_params.get("when")
        if when == "upcoming":
            qs = qs.filter(status__in=[BookingStatus.HELD, BookingStatus.PENDING, BookingStatus.CONFIRMED,
                                       BookingStatus.FULLY_PAID, BookingStatus.IN_PROGRESS]).order_by("start_at")
        elif when == "past":
            qs = qs.exclude(status__in=[BookingStatus.HELD, BookingStatus.PENDING, BookingStatus.CONFIRMED,
                                        BookingStatus.FULLY_PAID, BookingStatus.IN_PROGRESS])
        return qs

    def _out(self, booking, http_status=status.HTTP_200_OK, **extra):
        booking = self.get_queryset().model.objects.get(pk=booking.pk)
        return Response({**self.get_serializer(booking).data, **extra}, status=http_status)

    @idempotent("bookings.create")
    def create(self, request):
        if not IsCustomer().has_permission(request, self):
            raise NotAllowed("Only customer accounts can book artists.")
        s = BookingCreateInput(data=request.data)
        s.is_valid(raise_exception=True)
        v = s.validated_data
        quote = get_object_or_404(Quote, pk=v.pop("quote_id"), customer=request.user)
        booking = services.create_booking(request.user, quote, **v)
        payment = services.start_payment(booking.pk, request.user)
        return self._out(booking, status.HTTP_201_CREATED, payment=payment_payload(payment))

    @action(detail=True, methods=["post"])
    @idempotent("bookings.pay")
    def pay(self, request, pk=None):
        booking = self.get_object()
        plan = "full" if str(request.data.get("plan", "")) == "full" else "advance"
        payment = services.start_payment(booking.pk, request.user, plan)
        return Response(payment_payload(payment), status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["get"], url_path="cancel-preview")
    def cancel_preview(self, request, pk=None):
        booking = self.get_object()
        by = "artist" if request.user.role == "artist" else "customer"
        return Response({k: (str(v) if isinstance(v, Decimal) else v)
                         for k, v in services.cancellation_preview(booking, by).items()})

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        booking = self.get_object()
        s = ReasonInput(data=request.data)
        s.is_valid(raise_exception=True)
        reason = s.validated_data.get("reason", "")
        if request.user.role == "artist":
            if not reason:
                raise DomainError("Please tell the customer why you are cancelling.", code="REASON_REQUIRED")
            booking = services.artist_cancel(booking.pk, request.user, reason)
        else:
            booking = services.customer_cancel(booking.pk, request.user, reason)
        return self._out(booking)

    @action(detail=True, methods=["post"])
    def respond(self, request, pk=None):
        booking = self.get_object()
        accept = request.data.get("accept")
        if not isinstance(accept, bool):
            raise DomainError("Send accept: true or false.", code="VALIDATION_ERROR")
        booking = services.artist_respond(booking.pk, request.user, accept, str(request.data.get("reason", ""))[:200])
        return self._out(booking)

    @action(detail=True, methods=["post"], url_path="check-in")
    def check_in(self, request, pk=None):
        booking = self.get_object()
        try:
            lat, lng = Decimal(str(request.data["lat"])), Decimal(str(request.data["lng"]))
        except Exception:
            raise DomainError("Location is required to check in.", code="LOCATION_REQUIRED")
        booking = services.check_in(booking.pk, request.user, lat, lng)
        return self._out(booking)

    @action(detail=True, methods=["post"])
    def complete(self, request, pk=None):
        booking = services.confirm_completion(self.get_object().pk, request.user)
        return self._out(booking)

    @action(detail=True, methods=["post"], url_path="no-show")
    def no_show(self, request, pk=None):
        booking = services.report_no_show(self.get_object().pk, request.user, str(request.data.get("details", ""))[:255])
        return self._out(booking)

    @action(detail=True, methods=["post"])
    def dispute(self, request, pk=None):
        reason = str(request.data.get("reason", "")).strip()
        if len(reason) < 10:
            raise DomainError("Please describe the problem (at least 10 characters).", code="VALIDATION_ERROR")
        links = [str(x)[:300] for x in (request.data.get("evidence_links") or [])][:10]
        services.raise_dispute(self.get_object().pk, request.user, reason[:4000], links)
        return self._out(self.get_object())

    @action(detail=True, methods=["post"])
    def review(self, request, pk=None):
        booking = self.get_object()

        class In(serializers.Serializer):
            rating = serializers.IntegerField(min_value=1, max_value=5)
            punctuality = serializers.IntegerField(min_value=1, max_value=5, required=False)
            conduct = serializers.IntegerField(min_value=1, max_value=5, required=False)
            text = serializers.CharField(max_length=2000, required=False, allow_blank=True)

        s = In(data=request.data)
        s.is_valid(raise_exception=True)
        services.submit_review(booking, request.user, **s.validated_data)
        return self._out(booking, status.HTTP_201_CREATED)


class EventRequestSerializer(serializers.ModelSerializer):
    quotes = serializers.SerializerMethodField()
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = EventRequest
        fields = ["id", "event_type", "start_at", "end_at", "venue_name", "venue_address", "venue_city",
                  "venue_state_name", "venue_lat", "venue_lng", "organiser_name", "organiser_phone", "church_name",
                  "pastor_name", "pastor_phone", "preferred_artists", "budget", "audience_size",
                  "travel_stay_arrangement", "notes", "status", "status_label", "review_notes", "quotes", "created_at"]
        read_only_fields = ["status", "review_notes"]
        extra_kwargs = {"preferred_artists": {"required": False}}

    def get_quotes(self, obj):
        return QuoteSerializer(obj.quotes.all(), many=True).data

    def validate(self, attrs):
        if attrs["end_at"] <= attrs["start_at"]:
            raise serializers.ValidationError({"end_at": "End must be after start."})
        if attrs["venue_state_name"].strip().lower() in ("andhra pradesh", "telangana", "ap", "ts"):
            raise serializers.ValidationError({"venue_state_name": "For AP and Telangana, book directly from the artist page."})
        if not attrs.get("pastor_phone") and not attrs.get("church_name"):
            raise serializers.ValidationError({"church_name": "Add the church or pastor reference for verification."})
        return attrs


class EventRequestViewSet(mixins.CreateModelMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                          viewsets.GenericViewSet):
    permission_classes = [IsCustomer]
    serializer_class = EventRequestSerializer

    def get_queryset(self):
        return EventRequest.objects.filter(customer=self.request.user).prefetch_related("quotes")

    def perform_create(self, serializer):
        serializer.save(customer=self.request.user)


class NotificationViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    permission_classes = [IsAuthenticated]

    class S(serializers.ModelSerializer):
        """`link` is the website path; `data` is the same target for mobile apps,
        e.g. {"type": "booking", "id": "<uuid>", "role": "artist"} or {"type": "order", "id": "<uuid>", ...}."""

        class Meta:
            model = Notification
            fields = ["id", "template", "title", "body", "link", "data", "is_read", "created_at"]

    serializer_class = S

    def get_queryset(self):
        return Notification.objects.filter(user=self.request.user, channel=Notification.Channel.IN_APP)

    @action(detail=False, methods=["post"], url_path="mark-read")
    def mark_read(self, request):
        ids = request.data.get("ids")
        qs = self.get_queryset().filter(is_read=False)
        if isinstance(ids, list):
            qs = qs.filter(pk__in=[i for i in ids if isinstance(i, int)])
        return Response({"updated": qs.update(is_read=True)})

    @action(detail=False, methods=["get"], url_path="unread-count")
    def unread_count(self, request):
        return Response({"count": self.get_queryset().filter(is_read=False).count()})


# --------------------------------------------------------------------------- multi-artist orders

class OrderItemInput(serializers.Serializer):
    artist = serializers.SlugField()
    package = serializers.IntegerField()


class OrderQuoteInput(serializers.Serializer):
    items = OrderItemInput(many=True)
    event_type = serializers.ChoiceField(choices=EventType.choices)
    start_at = serializers.DateTimeField()
    venue_name = serializers.CharField(max_length=150)
    venue_address = serializers.CharField(max_length=500)
    venue_district = serializers.PrimaryKeyRelatedField(queryset=District.objects.filter(is_active=True))
    venue_lat = serializers.DecimalField(max_digits=9, decimal_places=6, min_value=Decimal("5"), max_value=Decimal("38"))
    venue_lng = serializers.DecimalField(max_digits=9, decimal_places=6, min_value=Decimal("67"), max_value=Decimal("98"))


class OrderCreateInput(serializers.Serializer):
    quote_ids = serializers.ListField(child=serializers.UUIDField(), min_length=1, max_length=8)
    payment_plan = serializers.ChoiceField(choices=Order.Plan.choices)
    local_contact_name = serializers.CharField(max_length=120)
    local_contact_phone = serializers.RegexField(r"^\+?\d{10,13}$")
    notes = serializers.CharField(max_length=4000, required=False, allow_blank=True)
    audience_size = serializers.IntegerField(min_value=1, max_value=100000, required=False)


def _money(v):
    return str(Decimal(v).quantize(Decimal("0.01")))


class OrderSerializer(serializers.ModelSerializer):
    bookings = serializers.SerializerMethodField()
    totals = serializers.SerializerMethodField()
    plan_label = serializers.CharField(source="get_payment_plan_display")
    event_type_label = serializers.CharField(source="get_event_type_display")
    district_name = serializers.CharField(source="venue_district.name", default=None)

    class Meta:
        model = Order
        fields = ["id", "reference", "payment_plan", "plan_label", "event_type", "event_type_label", "start_at",
                  "venue_name", "venue_address", "district_name", "bookings", "totals", "created_at"]

    def get_bookings(self, o):
        out = []
        for b in o.bookings.select_related("artist").order_by("created_at"):
            out.append({
                "id": str(b.id), "reference": b.reference, "status": b.status, "status_label": b.get_status_display(),
                "artist_response": b.artist_response, "verification_status": b.verification_status,
                "artist": {"slug": b.artist.slug, "stage_name": b.artist.stage_name, "category": b.artist.category,
                           "category_label": b.artist.get_category_display(),
                           "photo": b.artist.photo.url if b.artist.photo else None},
                "package_name": b.package_name, "start_at": b.start_at, "end_at": b.end_at,
                "package_price": _money(b.package_price), "travel_charge": _money(b.travel_charge),
                "stay_charge": _money(b.stay_charge), "service_fee": _money(b.service_fee), "total": _money(b.total),
                "advance_amount": _money(b.advance_amount), "amount_paid": _money(b.amount_paid),
                "amount_refunded": _money(b.amount_refunded), "hold_expires_at": b.hold_expires_at,
                "balance_due_at": b.balance_due_at,
            })
        return out

    def get_totals(self, o):
        bs = list(o.bookings.all())
        active = [b for b in bs if b.status not in ("expired", "closed", "cancelled_by_customer", "cancelled_by_artist")]
        held = [b for b in bs if b.status == BookingStatus.HELD]
        due_now = sum(((b.total if o.payment_plan == Order.Plan.FULL else b.advance_amount) for b in held), Decimal("0"))
        holds = [b.hold_expires_at for b in held if b.hold_expires_at]
        return {
            "total": _money(sum((b.total for b in active), Decimal("0"))),
            "advance": _money(sum((b.advance_amount for b in active), Decimal("0"))),
            "paid": _money(sum((b.amount_paid for b in bs), Decimal("0"))),
            "refunded": _money(sum((b.amount_refunded for b in bs), Decimal("0"))),
            "due_now": _money(due_now),
            "hold_expires_at": min(holds) if holds else None,
        }


class OrderViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    permission_classes = [IsCustomer]
    serializer_class = OrderSerializer

    def get_queryset(self):
        return Order.objects.filter(customer=self.request.user).select_related("venue_district")

    @action(detail=False, methods=["post"])
    def quote(self, request):
        s = OrderQuoteInput(data=request.data)
        s.is_valid(raise_exception=True)
        v = s.validated_data
        results = orders.quote_order(
            request.user, v["items"], event_type=v["event_type"], start_at=v["start_at"], venue_name=v["venue_name"],
            venue_address=v["venue_address"], venue_district=v["venue_district"], venue_lat=v["venue_lat"],
            venue_lng=v["venue_lng"],
        )
        quotes = [r["quote"] for r in results if "quote" in r]
        t = orders.totals(quotes)
        return Response({
            "items": [{"artist": r["artist"], "package": r["package"],
                       "quote": QuoteSerializer(r["quote"]).data if "quote" in r else None,
                       "error": r.get("error")} for r in results],
            "totals": {k: _money(val) for k, val in t.items()},
        }, status=status.HTTP_201_CREATED)

    @idempotent("orders.create")
    def create(self, request):
        s = OrderCreateInput(data=request.data)
        s.is_valid(raise_exception=True)
        v = s.validated_data
        order, payment = orders.create_order(
            request.user, v.pop("quote_ids"), v.pop("payment_plan"), **v,
        )
        return Response({**OrderSerializer(order).data, "payment": payment_payload(payment)}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        payment = orders.start_order_payment(self.get_object().pk, request.user)
        return Response(payment_payload(payment), status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        order = orders.cancel_order(self.get_object().pk, request.user, str(request.data.get("reason", ""))[:255])
        return Response(OrderSerializer(order).data)
