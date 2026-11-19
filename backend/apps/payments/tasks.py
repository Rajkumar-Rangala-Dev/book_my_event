import logging

from celery import shared_task
from django.db import transaction

from .gateways import get_gateway
from .models import Payment

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=5, default_retry_delay=120)
def process_refund(self, refund_id: str):
    with transaction.atomic():
        refund = Payment.objects.select_for_update(of=("self",)).select_related("refund_of").get(pk=refund_id)
        if refund.status in (Payment.Status.REFUNDED,):
            return
        try:
            gateway = get_gateway()
            refund.provider_refund_id = gateway.refund(
                refund.refund_of.provider_payment_id, refund.amount, {"reason": refund.reason[:200]})
            refund.status = Payment.Status.REFUNDED
            refund.save(update_fields=["provider_refund_id", "status", "updated_at"])
            return
        except Exception as exc:
            logger.exception("Refund %s failed", refund_id)
            refund.status = Payment.Status.FAILED
            refund.raw = {**refund.raw, "error": str(exc)[:300]}
            refund.save(update_fields=["status", "raw", "updated_at"])
            failure = exc
    if self.request.called_directly:
        return
    raise self.retry(exc=failure)
