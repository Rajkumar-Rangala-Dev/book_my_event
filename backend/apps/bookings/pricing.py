"""Quote calculation (PRD 5.3): package price + travel from the artist's base + stay + service fee."""
import math
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from apps.artists.models import ArtistProfile
from apps.core.geo import Route, route_between
from apps.policies.models import get_policy


def rupees(value) -> Decimal:
    return Decimal(value).quantize(Decimal("1"), rounding=ROUND_HALF_UP)


@dataclass
class PriceBreakdown:
    route: Route
    per_km_rate: Decimal
    package_price: Decimal
    travel_charge: Decimal
    stay_charge: Decimal
    service_fee: Decimal
    total: Decimal
    advance_amount: Decimal
    balance_amount: Decimal


def per_km_rate_for(artist: ArtistProfile) -> Decimal:
    if artist.per_km_rate is not None:
        return artist.per_km_rate
    return get_policy("group_per_km_rate") if artist.is_group else get_policy("per_km_rate")


def nights_between(start: datetime, end: datetime) -> int:
    return max(1, math.ceil((end - start) / timedelta(days=1)))


def calculate(
    artist: ArtistProfile,
    package_price: Decimal,
    venue_lat,
    venue_lng,
    start: datetime,
    end: datetime,
    *,
    travel_override: Decimal | None = None,
    stay_override: Decimal | None = None,
) -> PriceBreakdown:
    route = route_between(artist.base_lat, artist.base_lng, venue_lat, venue_lng)
    rate = per_km_rate_for(artist)

    if travel_override is not None:
        travel = rupees(travel_override)
    else:
        chargeable_one_way = max(Decimal("0"), route.distance_km - get_policy("free_radius_km"))
        travel = rupees(chargeable_one_way * 2 * rate)  # round trip

    if stay_override is not None:
        stay = rupees(stay_override)
    elif route.distance_km > get_policy("overnight_threshold_km"):
        rooms = max(1, math.ceil(artist.group_size / 2))
        stay = rupees(get_policy("stay_charge") * rooms * nights_between(start, end))
    else:
        stay = Decimal("0")

    package_price = rupees(package_price)
    service_fee = rupees(package_price * get_policy("service_fee_percent") / 100)
    total = package_price + travel + stay + service_fee
    advance = rupees(total * get_policy("advance_percent") / 100)
    return PriceBreakdown(route, rate, package_price, travel, stay, service_fee, total, advance, total - advance)
