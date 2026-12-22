import logging

from celery import shared_task
from django.db import transaction

from .gateways import get_gateway
from .models import Payment
from .refunds import apply_gateway_refund

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=5, default_retry_delay=120)
def process_refund(self, refund_id: str):
    """Send a refund to the gateway at most once.

    Our refund id goes into the gateway refund's notes and receipt. Before creating a refund we look for one
    carrying that id, so a retry after a timeout (gateway accepted, reply lost) does not refund twice.
    A refund the gateway reports as pending stays PENDING until the refund.processed webhook arrives.
    """
    with transaction.atomic():
        refund = Payment.objects.select_for_update(of=("self",)).select_related("refund_of").get(pk=refund_id)
        if refund.status == Payment.Status.REFUNDED:
            return
        try:
            original = refund.refund_of
            # Refund through the gateway that took the payment, even if PAYMENT_PROVIDER has changed since.
            gateway = get_gateway(original.provider)
            source, order_id = original.provider_payment_id, original.provider_order_id
            ref = str(refund.pk)
            result = gateway.find_refund(source, ref, order_id=order_id)
            if result is None:
                result = gateway.refund(source, refund.amount, {"refund_id": ref, "reason": refund.reason[:200]},
                                        receipt=ref, order_id=order_id)
            apply_gateway_refund(refund, result.refund_id, result.status, result.raw)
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
