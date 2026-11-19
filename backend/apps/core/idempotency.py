"""Idempotency-Key support for POST endpoints that create bookings or payments (PRD 9.3.5)."""
import functools
import json

from django.db import IntegrityError, transaction
from rest_framework.response import Response
from rest_framework.utils.encoders import JSONEncoder

from apps.core.exceptions import DomainError


def idempotent(endpoint: str, required: bool = True):
    def decorator(view_fn):
        @functools.wraps(view_fn)
        def wrapper(self, request, *args, **kwargs):
            from apps.payments.models import IdempotencyKey

            key = request.headers.get("Idempotency-Key", "").strip()
            if not key:
                if required:
                    raise DomainError("Idempotency-Key header is required.", code="IDEMPOTENCY_KEY_REQUIRED")
                return view_fn(self, request, *args, **kwargs)
            if len(key) > 80:
                raise DomainError("Idempotency-Key is too long.", code="IDEMPOTENCY_KEY_INVALID")
            existing = IdempotencyKey.objects.filter(key=key, user=request.user, endpoint=endpoint).first()
            if existing:
                return Response(existing.response_body, status=existing.response_status)
            response = view_fn(self, request, *args, **kwargs)
            if 200 <= response.status_code < 300:
                try:
                    body = json.loads(json.dumps(response.data, cls=JSONEncoder))
                    with transaction.atomic():
                        IdempotencyKey.objects.create(key=key, user=request.user, endpoint=endpoint,
                                                      response_status=response.status_code, response_body=body)
                except IntegrityError:
                    pass
            return response

        return wrapper

    return decorator
