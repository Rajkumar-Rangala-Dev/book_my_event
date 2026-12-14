"""Domain errors and a consistent API error format.

Every error response has the shape:
    {"error": {"code": "SLOT_UNAVAILABLE", "message": "...", "details": {...}}}
"""
import math

from django.core.exceptions import PermissionDenied, ValidationError as DjangoValidationError
from django.http import Http404
from rest_framework import exceptions as drf_exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler


class DomainError(Exception):
    code = "DOMAIN_ERROR"
    status_code = status.HTTP_400_BAD_REQUEST

    def __init__(self, message: str, code: str | None = None, details: dict | None = None):
        super().__init__(message)
        self.message = message
        if code:
            self.code = code
        self.details = details or {}


class SlotUnavailable(DomainError):
    code = "SLOT_UNAVAILABLE"
    status_code = status.HTTP_409_CONFLICT


class InvalidTransition(DomainError):
    code = "INVALID_STATE"
    status_code = status.HTTP_409_CONFLICT


class NotAllowed(DomainError):
    code = "NOT_ALLOWED"
    status_code = status.HTTP_403_FORBIDDEN


class PaymentError(DomainError):
    code = "PAYMENT_ERROR"
    status_code = status.HTTP_402_PAYMENT_REQUIRED


class RateLimited(DomainError):
    """HTTP 429. `details.retry_after` (seconds) and the Retry-After header let clients show a countdown."""

    code = "RATE_LIMITED"
    status_code = status.HTTP_429_TOO_MANY_REQUESTS

    def __init__(self, message: str, retry_after: int, code: str | None = None, details: dict | None = None):
        self.retry_after = max(1, int(retry_after))
        super().__init__(message, code=code, details={**(details or {}), "retry_after": self.retry_after})


# Headers set by DRF that must survive when the error body is rewritten.
_KEEP_HEADERS = ("Retry-After", "WWW-Authenticate")


def _error(code: str, message: str, http_status: int, details=None) -> Response:
    return Response({"error": {"code": code, "message": message, "details": details or {}}}, status=http_status)


def api_exception_handler(exc, context):
    if isinstance(exc, RateLimited):
        response = _error(exc.code, exc.message, exc.status_code, exc.details)
        response["Retry-After"] = str(exc.retry_after)
        return response
    if isinstance(exc, DomainError):
        return _error(exc.code, exc.message, exc.status_code, exc.details)
    if isinstance(exc, DjangoValidationError):
        details = exc.message_dict if hasattr(exc, "error_dict") else {"non_field_errors": exc.messages}
        return _error("VALIDATION_ERROR", "Please check the highlighted fields.", 400, details)
    if isinstance(exc, Http404):
        exc = drf_exceptions.NotFound()
    elif isinstance(exc, PermissionDenied):
        exc = drf_exceptions.PermissionDenied()

    response = exception_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, drf_exceptions.ValidationError):
        return _error("VALIDATION_ERROR", "Please check the highlighted fields.", response.status_code, response.data)
    code = getattr(exc, "default_code", "error").upper()
    detail = response.data.get("detail", str(exc)) if isinstance(response.data, dict) else str(exc)
    details = {}
    if isinstance(exc, drf_exceptions.Throttled) and exc.wait is not None:
        details["retry_after"] = max(1, math.ceil(exc.wait))
    new = _error(code, str(detail), response.status_code, details)
    for header in _KEEP_HEADERS:
        if header in response:
            new[header] = response[header]
    return new
