from django.db import connection
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.artists.models import ArtistCategory, SongType
from apps.policies.models import get_policy

from .models import District, EventType, Language


@extend_schema(responses=OpenApiTypes.OBJECT)
class HealthView(APIView):
    permission_classes = [AllowAny]
    authentication_classes: list = []

    def get(self, request):
        with connection.cursor() as cur:
            cur.execute("SELECT 1")
        return Response({"status": "ok"})


def _choices(enum):
    return [{"value": v, "label": label} for v, label in enum.choices]


@extend_schema(responses=OpenApiTypes.OBJECT)
class MetaView(APIView):
    """Reference data for clients: districts, event types, categories and the public booking rules."""

    permission_classes = [AllowAny]

    def get(self, request):
        districts = [
            {"id": d.id, "name": d.name, "name_te": d.name_te, "state": d.state, "slug": d.slug,
             "lat": float(d.lat), "lng": float(d.lng)}
            for d in District.objects.filter(is_active=True)
        ]
        return Response({
            "districts": districts,
            "states": [{"value": "AP", "label": "Andhra Pradesh"}, {"value": "TS", "label": "Telangana"}],
            "event_types": _choices(EventType),
            "categories": _choices(ArtistCategory),
            "languages": _choices(Language),
            "song_types": _choices(SongType),
            "rules": {
                "hold_minutes": get_policy("hold_minutes"),
                "min_notice_hours": get_policy("min_notice_hours"),
                "free_cancel_hours": get_policy("free_cancel_hours"),
                "balance_due_hours": get_policy("balance_due_hours"),
                "advance_percent": str(get_policy("advance_percent")),
                "service_fee_percent": str(get_policy("service_fee_percent")),
                "artist_response_hours": get_policy("artist_response_hours"),
            },
        })
