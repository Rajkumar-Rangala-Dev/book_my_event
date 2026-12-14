"""Payment gateway abstraction.

`razorpay` is the production gateway. `fake` exists only for local development and automated
tests; it is refused when DEBUG is False.
"""
import hashlib
import hmac
import secrets
from dataclasses import dataclass, field
from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


@dataclass
class Order:
    order_id: str
    amount_paise: int
    currency: str
    key_id: str
    provider: str


@dataclass
class RefundResult:
    refund_id: str
    status: str  # pending | processed | failed (Razorpay refund statuses)
    raw: dict = field(default_factory=dict)


def to_paise(amount: Decimal) -> int:
    return int((Decimal(amount) * 100).quantize(Decimal("1")))


def _matching_refund(items, refund_ref: str) -> RefundResult | None:
    """The newest refund carrying our internal refund id in its notes, ignoring failed ones."""
    for item in sorted(items, key=lambda r: r.get("created_at") or 0, reverse=True):
        if (item.get("notes") or {}).get("refund_id") == refund_ref and item.get("status") != "failed":
            return RefundResult(item["id"], item.get("status") or "pending", item)
    return None


class FakeGateway:
    """In-memory stand-in for Razorpay. Refunds are kept per process so `find_refund` behaves like the real API.
    Tests can set `refund_status` to "pending" to mimic Razorpay accepting a refund without processing it yet."""

    name = "fake"
    refund_status = "processed"
    refunds: dict[str, list[dict]] = {}

    def create_order(self, amount: Decimal, receipt: str, notes: dict) -> Order:
        return Order(f"order_fake_{secrets.token_hex(8)}", to_paise(amount), "INR", "fake_key", self.name)

    def verify_payment_signature(self, order_id: str, payment_id: str, signature: str) -> bool:
        return signature == self.sign(order_id, payment_id)

    @staticmethod
    def sign(order_id: str, payment_id: str) -> str:
        return hmac.new(settings.SECRET_KEY.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()

    def verify_webhook(self, body: bytes, signature: str) -> bool:
        return False

    def refund(self, payment_id: str, amount: Decimal, notes: dict, receipt: str = "") -> RefundResult:
        item = {"id": f"rfnd_fake_{secrets.token_hex(6)}", "payment_id": payment_id, "amount": to_paise(amount),
                "notes": dict(notes), "receipt": receipt, "status": self.refund_status,
                "created_at": len(self.refunds.get(payment_id, [])) + 1}
        self.refunds.setdefault(payment_id, []).append(item)
        return RefundResult(item["id"], item["status"], item)

    def find_refund(self, payment_id: str, refund_ref: str) -> RefundResult | None:
        return _matching_refund(self.refunds.get(payment_id, []), refund_ref)


class RazorpayGateway:
    name = "razorpay"

    def __init__(self):
        if not (settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET):
            raise ImproperlyConfigured("RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required")
        self._client = None

    @property
    def client(self):
        # Created on first use, so webhook signature checks do not depend on the SDK importing cleanly.
        if self._client is None:
            import razorpay

            self._client = razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))
        return self._client

    def create_order(self, amount: Decimal, receipt: str, notes: dict) -> Order:
        data = self.client.order.create(
            {"amount": to_paise(amount), "currency": "INR", "receipt": receipt[:40], "notes": notes, "payment_capture": 1}
        )
        return Order(data["id"], data["amount"], data["currency"], settings.RAZORPAY_KEY_ID, self.name)

    def verify_payment_signature(self, order_id: str, payment_id: str, signature: str) -> bool:
        expected = hmac.new(
            settings.RAZORPAY_KEY_SECRET.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256
        ).hexdigest()
        return hmac.compare_digest(expected, signature or "")

    def verify_webhook(self, body: bytes, signature: str) -> bool:
        if not settings.RAZORPAY_WEBHOOK_SECRET:
            return False
        expected = hmac.new(settings.RAZORPAY_WEBHOOK_SECRET.encode(), body, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, signature or "")

    def refund(self, payment_id: str, amount: Decimal, notes: dict, receipt: str = "") -> RefundResult:
        body = {"amount": to_paise(amount), "notes": notes, "speed": "normal"}
        if receipt:
            body["receipt"] = receipt[:40]
        data = self.client.payment.refund(payment_id, body)
        return RefundResult(data["id"], data.get("status") or "pending", data)

    def find_refund(self, payment_id: str, refund_ref: str) -> RefundResult | None:
        """Look for a refund we already created (matched on notes.refund_id), e.g. after a timeout."""
        items, skip = [], 0
        while True:
            page = self.client.payment.fetch_multiple_refund(payment_id, {"count": 100, "skip": skip})
            batch = page.get("items") or []
            items.extend(batch)
            if len(batch) < 100:
                break
            skip += 100
        return _matching_refund(items, refund_ref)


def get_gateway():
    if settings.PAYMENT_PROVIDER == "razorpay":
        return RazorpayGateway()
    if settings.PAYMENT_PROVIDER == "fake":
        if not settings.DEBUG and not getattr(settings, "TESTING", False):
            raise ImproperlyConfigured("The fake payment gateway cannot be used in production")
        return FakeGateway()
    raise ImproperlyConfigured(f"Unknown PAYMENT_PROVIDER {settings.PAYMENT_PROVIDER}")
