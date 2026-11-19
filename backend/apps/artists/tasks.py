from celery import shared_task
from django.utils import timezone

from apps.policies.models import get_policy

from .models import ArtistProfile


@shared_task
def enforce_deposit_phase():
    """Phase B (PRD 5.8): from the configured date every artist must hold a deposit to accept new bookings."""
    phase_b = get_policy("deposit_phase_b_date")
    if phase_b is None or timezone.localdate() < phase_b:
        return 0
    return ArtistProfile.objects.filter(deposit_required=False).update(deposit_required=True)
