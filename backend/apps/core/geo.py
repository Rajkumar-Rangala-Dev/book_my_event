"""Distance and travel-time estimation.

`haversine` gives a road-distance estimate from straight-line distance (no API key needed).
`google` uses the Google Maps Distance Matrix API for real road distance and duration.
"""
import logging
import math
from dataclasses import dataclass
from decimal import Decimal

import requests
from django.conf import settings

logger = logging.getLogger(__name__)

ROAD_FACTOR = 1.3  # straight-line to road distance, typical for South Indian road networks
AVG_SPEED_KMH = 45


@dataclass(frozen=True)
class Route:
    distance_km: Decimal  # one way
    duration_minutes: int  # one way
    source: str


def haversine_km(lat1, lng1, lat2, lng2) -> float:
    r = 6371.0
    p1, p2 = math.radians(float(lat1)), math.radians(float(lat2))
    dp = p2 - p1
    dl = math.radians(float(lng2) - float(lng1))
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _estimate(lat1, lng1, lat2, lng2) -> Route:
    km = haversine_km(lat1, lng1, lat2, lng2) * ROAD_FACTOR
    minutes = int(math.ceil(km / AVG_SPEED_KMH * 60)) if km > 0 else 0
    return Route(Decimal(str(round(km, 1))), minutes, "estimate")


def _google(lat1, lng1, lat2, lng2) -> Route:
    resp = requests.get(
        "https://maps.googleapis.com/maps/api/distancematrix/json",
        params={
            "origins": f"{lat1},{lng1}",
            "destinations": f"{lat2},{lng2}",
            "mode": "driving",
            "key": settings.GOOGLE_MAPS_API_KEY,
        },
        timeout=8,
    )
    resp.raise_for_status()
    element = resp.json()["rows"][0]["elements"][0]
    if element.get("status") != "OK":
        raise ValueError(f"Distance Matrix status {element.get('status')}")
    km = element["distance"]["value"] / 1000
    minutes = int(math.ceil(element["duration"]["value"] / 60))
    return Route(Decimal(str(round(km, 1))), minutes, "google")


def route_between(lat1, lng1, lat2, lng2) -> Route:
    if settings.MAPS_PROVIDER == "google" and settings.GOOGLE_MAPS_API_KEY:
        try:
            return _google(lat1, lng1, lat2, lng2)
        except Exception:  # fall back rather than block a booking
            logger.exception("Google distance lookup failed; using estimate")
    return _estimate(lat1, lng1, lat2, lng2)
