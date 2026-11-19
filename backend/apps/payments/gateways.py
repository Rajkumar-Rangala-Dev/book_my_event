"""Payment gateway abstraction.

`razorpay` is the production gateway. `fake` exists only for local development and automated
tests; it is refused when DEBUG is False.
"""
import hashlib
import hmac
import secrets
from dataclasses import dataclass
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


def to_paise(amount: Decimal) -> int:
    return int((Decimal(amount) * 100).quantize(Decimal("1")))


class FakeGateway:
    name = "fake"

    def create_order(self, amount: Decimal, receipt: str, notes: dict) -> Order:
        return Order(f"order_fake_{secrets.token_hex(8)}", to_paise(amount), "INR", "fake_key", self.name)

    def verify_payment_signature(self, order_id: str, payment_id: str, signature: str) -> bool:
        return signature == self.sign(order_id, payment_id)

    @staticmethod
    def sign(order_id: str, payment_id: str) -> str:
        return hmac.new(settings.SECRET_KEY.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()

    def verify_webhook(self, body: bytes, signature: str) -> bool:
        return False

    def refund(self, payment_id: str, amount: Decimal, notes: dict) -> str:
        return f"rfnd_fake_{secrets.token_hex(6)}"


class RazorpayGateway:
    name = "razorpay"

    def __init__(self):
        import razorpay

        if not (settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET):
            raise ImproperlyConfigured("RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required")
        self.client = razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))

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

    def refund(self, payment_id: str, amount: Decimal, notes: dict) -> str:
        data = self.client.payment.refund(payment_id, {"amount": to_paise(amount), "notes": notes, "speed": "normal"})
        return data["id"]


def get_gateway():
    if settings.PAYMENT_PROVIDER == "razorpay":
        return RazorpayGateway()
    if settings.PAYMENT_PROVIDER == "fake":
        if not settings.DEBUG and not getattr(settings, "TESTING", False):
            raise ImproperlyConfigured("The fake payment gateway cannot be used in production")
        return FakeGateway()
    raise ImproperlyConfigured(f"Unknown PAYMENT_PROVIDER {settings.PAYMENT_PROVIDER}")
