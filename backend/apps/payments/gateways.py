"""Payment gateway abstraction.

`cashfree` and `razorpay` are the production gateways; PAYMENT_PROVIDER picks the one used for new
payments. Existing payments always go back to the gateway that took them (see `get_gateway(name)`),
so refunds keep working after switching providers. `fake` exists only for local development and
automated tests; it is refused when DEBUG is False.

Every gateway implements:
- create_order(amount, receipt, notes, customer=None) -> Order
- confirm_checkout(order_id, data) -> provider payment id, or raise CheckoutNotComplete
- verify_webhook(body, signature, timestamp="") -> bool
- refund(payment_id, amount, notes, receipt="", order_id="") -> RefundResult
- find_refund(payment_id, refund_ref, order_id="") -> RefundResult | None
Refund statuses are normalised to Razorpay's words: pending | processed | failed.
"""
import base64
import hashlib
import hmac
import logging
import re
import secrets
from dataclasses import dataclass, field
from decimal import Decimal

import requests
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

logger = logging.getLogger(__name__)


class CheckoutNotComplete(Exception):
    """The customer has not paid yet (still in progress, failed or abandoned)."""

    def __init__(self, message: str, *, pending: bool = False):
        super().__init__(message)
        self.pending = pending


@dataclass
class Order:
    order_id: str
    amount_paise: int
    currency: str
    key_id: str
    provider: str
    session_id: str = ""  # Cashfree payment_session_id, passed to the web and mobile checkout SDKs

    def client_data(self) -> dict:
        """What is stored on the Payment and sent to the client to open the checkout."""
        data = {"key_id": self.key_id, "amount_paise": self.amount_paise}
        if self.session_id:
            data["session_id"] = self.session_id
        return data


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

    def create_order(self, amount: Decimal, receipt: str, notes: dict, customer=None) -> Order:
        return Order(f"order_fake_{secrets.token_hex(8)}", to_paise(amount), "INR", "fake_key", self.name)

    def verify_payment_signature(self, order_id: str, payment_id: str, signature: str) -> bool:
        return signature == self.sign(order_id, payment_id)

    def confirm_checkout(self, order_id: str, data: dict) -> str:
        return _razorpay_style_confirm(self, order_id, data)

    @staticmethod
    def sign(order_id: str, payment_id: str) -> str:
        return hmac.new(settings.SECRET_KEY.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()

    def verify_webhook(self, body: bytes, signature: str, timestamp: str = "") -> bool:
        return False

    def refund(self, payment_id: str, amount: Decimal, notes: dict, receipt: str = "", order_id: str = "") -> RefundResult:
        item = {"id": f"rfnd_fake_{secrets.token_hex(6)}", "payment_id": payment_id, "amount": to_paise(amount),
                "notes": dict(notes), "receipt": receipt, "status": self.refund_status,
                "created_at": len(self.refunds.get(payment_id, [])) + 1}
        self.refunds.setdefault(payment_id, []).append(item)
        return RefundResult(item["id"], item["status"], item)

    def find_refund(self, payment_id: str, refund_ref: str, order_id: str = "") -> RefundResult | None:
        return _matching_refund(self.refunds.get(payment_id, []), refund_ref)


def _razorpay_style_confirm(gateway, order_id: str, data: dict) -> str:
    """Razorpay Checkout returns order id, payment id and a signature; the signature proves the payment."""
    rzp_order, payment_id, signature = (data.get("razorpay_order_id"), data.get("razorpay_payment_id"),
                                        data.get("razorpay_signature"))
    if not (rzp_order and payment_id and signature):
        raise CheckoutNotComplete("Payment details are missing.")
    if rzp_order != order_id:
        raise CheckoutNotComplete("Order does not match this payment.")
    if not gateway.verify_payment_signature(rzp_order, payment_id, signature):
        raise CheckoutNotComplete("Payment signature could not be verified.")
    return payment_id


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

    def create_order(self, amount: Decimal, receipt: str, notes: dict, customer=None) -> Order:
        data = self.client.order.create(
            {"amount": to_paise(amount), "currency": "INR", "receipt": receipt[:40], "notes": notes, "payment_capture": 1}
        )
        return Order(data["id"], data["amount"], data["currency"], settings.RAZORPAY_KEY_ID, self.name)

    def verify_payment_signature(self, order_id: str, payment_id: str, signature: str) -> bool:
        expected = hmac.new(
            settings.RAZORPAY_KEY_SECRET.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256
        ).hexdigest()
        return hmac.compare_digest(expected, signature or "")

    def confirm_checkout(self, order_id: str, data: dict) -> str:
        return _razorpay_style_confirm(self, order_id, data)

    def verify_webhook(self, body: bytes, signature: str, timestamp: str = "") -> bool:
        return razorpay_webhook_valid(body, signature)

    def refund(self, payment_id: str, amount: Decimal, notes: dict, receipt: str = "", order_id: str = "") -> RefundResult:
        body = {"amount": to_paise(amount), "notes": notes, "speed": "normal"}
        if receipt:
            body["receipt"] = receipt[:40]
        data = self.client.payment.refund(payment_id, body)
        return RefundResult(data["id"], data.get("status") or "pending", data)

    def find_refund(self, payment_id: str, refund_ref: str, order_id: str = "") -> RefundResult | None:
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


def razorpay_webhook_valid(body: bytes, signature: str) -> bool:
    """HMAC-SHA256 of the raw body with the webhook secret, hex encoded (X-Razorpay-Signature)."""
    if not settings.RAZORPAY_WEBHOOK_SECRET or not signature:
        return False
    expected = hmac.new(settings.RAZORPAY_WEBHOOK_SECRET.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def cashfree_webhook_valid(body: bytes, signature: str, timestamp: str) -> bool:
    """base64(HMAC-SHA256(x-webhook-timestamp + raw body, secret key)), sent as x-webhook-signature."""
    if not (settings.CASHFREE_SECRET_KEY and signature and timestamp):
        return False
    digest = hmac.new(settings.CASHFREE_SECRET_KEY.encode(), timestamp.encode() + body, hashlib.sha256).digest()
    return hmac.compare_digest(base64.b64encode(digest).decode(), signature)


CASHFREE_HOSTS = {"sandbox": "https://sandbox.cashfree.com/pg", "production": "https://api.cashfree.com/pg"}
# Cashfree refund statuses -> the gateway-neutral words used by apps.payments.refunds.
CASHFREE_REFUND_STATUS = {"SUCCESS": "processed", "PENDING": "pending", "ONHOLD": "pending",
                          "CANCELLED": "failed", "FAILED": "failed"}


class CashfreeError(Exception):
    def __init__(self, status: int, payload: dict):
        super().__init__(f"Cashfree API error {status}: {payload.get('code') or ''} {payload.get('message') or ''}".strip())
        self.status, self.payload = status, payload


class CashfreeGateway:
    """Cashfree Payment Gateway, API version 2025-01-01.

    - Orders: we choose the order id. Cashfree returns a `payment_session_id` that the web (cashfree.js)
      and mobile (Flutter/Android/iOS) SDKs open. There is no client-side signature, so a payment is
      confirmed by asking Cashfree for the order's payments from the server.
    - Webhooks: base64(HMAC-SHA256(timestamp + raw body, secret key)) in `x-webhook-signature`.
    - Refunds: we choose the refund id (our Payment id), so Cashfree itself refuses a second refund with
      the same id, and we can look a refund up by that id after a timeout.
    """

    name = "cashfree"
    TIMEOUT = 20

    def __init__(self):
        if not (settings.CASHFREE_APP_ID and settings.CASHFREE_SECRET_KEY):
            raise ImproperlyConfigured("CASHFREE_APP_ID and CASHFREE_SECRET_KEY are required")
        if settings.CASHFREE_ENV not in CASHFREE_HOSTS:
            raise ImproperlyConfigured("CASHFREE_ENV must be 'sandbox' or 'production'")
        self.base = CASHFREE_HOSTS[settings.CASHFREE_ENV]

    def _request(self, method: str, path: str, json_body: dict | None = None, idempotency_key: str = "") -> dict:
        headers = {
            "x-client-id": settings.CASHFREE_APP_ID, "x-client-secret": settings.CASHFREE_SECRET_KEY,
            "x-api-version": settings.CASHFREE_API_VERSION, "Content-Type": "application/json", "Accept": "application/json",
        }
        if idempotency_key:
            headers["x-idempotency-key"] = idempotency_key
        r = requests.request(method, self.base + path, json=json_body, headers=headers, timeout=self.TIMEOUT)
        try:
            payload = r.json()
        except ValueError:
            payload = {"message": r.text[:200]}
        if r.status_code >= 400:
            raise CashfreeError(r.status_code, payload if isinstance(payload, dict) else {"message": str(payload)[:200]})
        return payload

    @staticmethod
    def _order_id(receipt: str) -> str:
        # 3-45 characters, letters, digits, "-" and "_"; must be unique per merchant, hence the random tail.
        return f"{re.sub(r'[^A-Za-z0-9_-]', '-', receipt)[:32]}-{secrets.token_hex(5)}"

    @staticmethod
    def _customer(customer) -> dict:
        if customer is None:
            raise ImproperlyConfigured("Cashfree orders need the paying customer")
        digits = re.sub(r"\D", "", customer.phone or "")[-10:]
        details = {"customer_id": f"u{customer.pk}", "customer_phone": digits}
        name = (customer.full_name or "").strip()
        if len(name) >= 3:
            details["customer_name"] = name[:100]
        if getattr(customer, "email", ""):
            details["customer_email"] = customer.email[:100]
        return details

    def create_order(self, amount: Decimal, receipt: str, notes: dict, customer=None) -> Order:
        order_id = self._order_id(receipt)
        body = {
            "order_id": order_id, "order_amount": float(Decimal(amount).quantize(Decimal("0.01"))), "order_currency": "INR",
            "customer_details": self._customer(customer),
            "order_tags": {k: str(v)[:250] for k, v in notes.items()},
        }
        if settings.CASHFREE_RETURN_URL:
            body["order_meta"] = {"return_url": settings.CASHFREE_RETURN_URL.replace("{order_id}", order_id)}
        data = self._request("POST", "/orders", body, idempotency_key=order_id)
        return Order(data["order_id"], to_paise(amount), data.get("order_currency", "INR"), "", self.name,
                     session_id=data["payment_session_id"])

    def confirm_checkout(self, order_id: str, data: dict) -> str:
        """Ask Cashfree whether the order has a successful payment (the client's word is never trusted)."""
        payments = self._request("GET", f"/orders/{order_id}/payments")
        if not isinstance(payments, list):
            payments = []
        for p in payments:
            if p.get("payment_status") == "SUCCESS":
                return str(p["cf_payment_id"])
        pending = any(p.get("payment_status") in ("PENDING", "NOT_ATTEMPTED") for p in payments)
        raise CheckoutNotComplete("The payment is still being processed." if pending
                                  else "We have not received this payment yet.", pending=pending)

    def verify_webhook(self, body: bytes, signature: str, timestamp: str = "") -> bool:
        return cashfree_webhook_valid(body, signature, timestamp)

    @staticmethod
    def _refund_result(data: dict) -> RefundResult:
        status = CASHFREE_REFUND_STATUS.get(str(data.get("refund_status") or "").upper(), "pending")
        return RefundResult(str(data.get("cf_refund_id") or data.get("refund_id") or ""), status, data)

    # Our refund id is the Payment UUID (36 chars). A cancelled refund can't be reused, so retries after a
    # failure use "<uuid>-r1", "<uuid>-r2", ... (Cashfree allows up to 40 characters).
    MAX_REFUND_ATTEMPTS = 4

    @classmethod
    def refund_ids(cls, refund_ref: str) -> list[str]:
        return [refund_ref] + [f"{refund_ref}-r{n}" for n in range(1, cls.MAX_REFUND_ATTEMPTS)]

    @staticmethod
    def base_refund_ref(cashfree_refund_id: str) -> str:
        return re.sub(r"-r\d+$", "", cashfree_refund_id or "")

    def _get_refund(self, order_id: str, refund_id: str) -> RefundResult | None:
        try:
            return self._refund_result(self._request("GET", f"/orders/{order_id}/refunds/{refund_id}"))
        except CashfreeError as exc:
            if exc.status == 404:
                return None
            raise

    def refund(self, payment_id: str, amount: Decimal, notes: dict, receipt: str = "", order_id: str = "") -> RefundResult:
        if not order_id:
            raise ImproperlyConfigured("Cashfree refunds need the order id")
        ref = notes.get("refund_id") or receipt
        body = {"refund_amount": float(Decimal(amount).quantize(Decimal("0.01"))), "refund_speed": "STANDARD"}
        reason = (notes.get("reason") or "").strip()
        if len(reason) >= 3:
            body["refund_note"] = reason[:100]
        # Use the first refund id Cashfree has never seen. Cashfree rejects a repeated id, so even a racing
        # retry cannot refund twice under the same id.
        for refund_id in self.refund_ids(ref):
            existing = self._get_refund(order_id, refund_id)
            if existing is None:
                data = self._request("POST", f"/orders/{order_id}/refunds", {**body, "refund_id": refund_id},
                                     idempotency_key=refund_id)
                return self._refund_result(data)
            if existing.status != "failed":
                return existing
        raise CashfreeError(409, {"message": f"Refund {ref} failed {self.MAX_REFUND_ATTEMPTS} times; refund it from the "
                                             "Cashfree dashboard"})

    def find_refund(self, payment_id: str, refund_ref: str, order_id: str = "") -> RefundResult | None:
        """A refund created before a timeout is found by our id, so it is not created twice."""
        if not order_id:
            return None
        for refund_id in self.refund_ids(refund_ref):
            result = self._get_refund(order_id, refund_id)
            if result is None:
                return None  # ids are used in order, so nothing later exists either
            if result.status != "failed":
                return result
        return None


GATEWAYS = {"razorpay": RazorpayGateway, "cashfree": CashfreeGateway}


def get_gateway(name: str | None = None):
    """The gateway for new payments, or for `name` (the provider an existing payment was taken with)."""
    name = name or settings.PAYMENT_PROVIDER
    if name in GATEWAYS:
        return GATEWAYS[name]()
    if name == "fake":
        if not settings.DEBUG and not getattr(settings, "TESTING", False):
            raise ImproperlyConfigured("The fake payment gateway cannot be used in production")
        return FakeGateway()
    raise ImproperlyConfigured(f"Unknown PAYMENT_PROVIDER {name}")
