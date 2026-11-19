from decimal import Decimal

from django.core.cache import cache
from django.db import models

# Default business rules. Every value can be overridden in the admin (Policy settings).
DEFAULTS: dict[str, tuple[str, object, str]] = {
    # key: (type, default, description)
    "hold_minutes": ("int", 15, "Minutes a slot is held while the customer pays the advance"),
    "artist_response_hours": ("int", 24, "Hours the artist has to accept or decline"),
    "verification_hours": ("int", 24, "Hours for admin to verify an in-state event"),
    "min_notice_hours": ("int", 72, "Minimum hours between booking and event start"),
    "max_event_hours": ("int", 72, "Maximum length of one booking in hours"),
    "free_cancel_hours": ("int", 72, "Customers cancel free of charge before this many hours to the event"),
    "balance_due_hours": ("int", 48, "Balance must be paid this many hours before the event"),
    "out_of_state_full_payment_days": ("int", 7, "Out-of-state bookings: full payment due this many days before"),
    "advance_percent": ("decimal", Decimal("30"), "Advance taken at booking, % of total"),
    "service_fee_percent": ("decimal", Decimal("5"), "Customer service fee, % of performance fee"),
    "commission_percent": ("decimal", Decimal("10"), "Platform commission from artist, % of performance fee"),
    "per_km_rate": ("decimal", Decimal("12"), "Default travel rate per km (solo artists), INR"),
    "group_per_km_rate": ("decimal", Decimal("20"), "Default travel rate per km (bands, choirs), INR"),
    "free_radius_km": ("decimal", Decimal("20"), "No travel charge within this one-way distance"),
    "overnight_threshold_km": ("decimal", Decimal("250"), "Add stay charge beyond this one-way distance"),
    "stay_charge": ("decimal", Decimal("2500"), "Stay charge per night, INR"),
    "late_cancel_artist_share_percent": ("decimal", Decimal("70"), "Share of a forfeited advance paid to the artist"),
    "artist_penalty_72h_percent": ("decimal", Decimal("20"), "Artist penalty for cancelling within 72 h, % of fee"),
    "artist_penalty_24h_percent": ("decimal", Decimal("50"), "Artist penalty for cancelling within 24 h, % of fee"),
    "artist_penalty_no_show_percent": ("decimal", Decimal("100"), "Artist penalty for a no-show, % of fee"),
    "artist_penalty_cap": ("decimal", Decimal("25000"), "Maximum penalty per booking, INR"),
    "strike_limit": ("int", 3, "Strikes within 12 months before suspension"),
    "deposit_solo": ("decimal", Decimal("3000"), "Security deposit for solo artists, INR"),
    "deposit_group": ("decimal", Decimal("7500"), "Security deposit for bands and choirs, INR"),
    "deposit_phase_b_date": ("date", None, "From this date, all artists must hold a deposit to accept bookings"),
    "checkin_radius_m": ("int", 750, "Check-in allowed within this distance of the venue"),
    "checkin_window_hours": ("int", 4, "Check-in opens this many hours before event start"),
    "auto_complete_hours": ("int", 48, "Bookings auto-complete this many hours after the event ends"),
    "payout_delay_hours": ("int", 24, "Payout is created this many hours after completion"),
}

CACHE_KEY = "policy:{}"


class PolicyConfig(models.Model):
    key = models.CharField(max_length=60, unique=True, choices=[(k, k) for k in DEFAULTS])
    value = models.CharField(max_length=60, help_text="Number (e.g. 30) or date (YYYY-MM-DD). Empty for none.", blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Policy setting"

    def __str__(self):
        return f"{self.key} = {self.value}"

    @property
    def description(self):
        return DEFAULTS.get(self.key, ("", "", ""))[2]

    def save(self, *args, **kwargs):
        _parse(self.key, self.value)  # validate
        super().save(*args, **kwargs)
        cache.delete(CACHE_KEY.format(self.key))


def _parse(key: str, raw: str):
    from datetime import date

    kind = DEFAULTS[key][0]
    if raw in ("", None):
        return None
    if kind == "int":
        return int(raw)
    if kind == "decimal":
        return Decimal(str(raw))
    if kind == "date":
        return date.fromisoformat(raw)
    return raw


def get_policy(key: str):
    if key not in DEFAULTS:
        raise KeyError(key)
    cache_key = CACHE_KEY.format(key)
    sentinel = object()
    cached = cache.get(cache_key, sentinel)
    if cached is not sentinel:
        return cached
    row = PolicyConfig.objects.filter(key=key).first()
    value = _parse(key, row.value) if row else DEFAULTS[key][1]
    cache.set(cache_key, value, 300)
    return value
