"""Refund state changes shared by the refund task and the Razorpay webhook."""
import logging

from .models import Payment

logger = logging.getLogger(__name__)

# Gateway refund status -> our status. Razorpay reports "pending" until the refund is processed.
STATUS_MAP = {
    "processed": Payment.Status.REFUNDED,
    "pending": Payment.Status.PENDING,
    "created": Payment.Status.PENDING,
    "failed": Payment.Status.FAILED,
}


def apply_gateway_refund(refund: Payment, provider_refund_id: str, gateway_status: str, raw: dict | None = None):
    """Record what the gateway says about a refund. A late "pending" never moves a refunded row back."""
    new_status = STATUS_MAP.get(gateway_status, Payment.Status.PENDING)
    if refund.status == Payment.Status.REFUNDED and new_status == Payment.Status.PENDING:
        return refund
    refund.provider_refund_id = provider_refund_id or refund.provider_refund_id
    refund.status = new_status
    info = {"gateway_status": gateway_status}
    if refund.status == Payment.Status.FAILED:
        info["error"] = _failure_reason(raw)
    else:
        refund.raw.pop("error", None)
    refund.raw = {**refund.raw, **info}
    refund.save(update_fields=["provider_refund_id", "status", "raw", "updated_at"])
    if refund.status == Payment.Status.FAILED:
        report_refund_failure(refund, info["error"])
    return refund


def report_refund_failure(refund: Payment, reason: str):
    """ERROR log (reaches Sentry). Admins retry from Payments -> filter Failed -> "Retry failed refunds"."""
    booking = refund.booking.reference if refund.booking_id else "-"
    logger.error("Refund FAILED: refund %s (gateway %s) of ₹%s for booking %s: %s. Retry it from the admin.",
                 refund.pk, refund.provider_refund_id or "-", refund.amount, booking, reason)


def _failure_reason(raw: dict | None) -> str:
    raw = raw or {}
    parts = [str(raw.get(k)) for k in ("error_code", "error_description", "failure_reason") if raw.get(k)]
    return ("; ".join(parts) or "Refund failed at the payment gateway")[:300]
