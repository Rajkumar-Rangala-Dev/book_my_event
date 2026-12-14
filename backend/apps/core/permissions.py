from django.conf import settings
from rest_framework.permissions import BasePermission


class IsCustomer(BasePermission):
    message = "This action is only for customer accounts."

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and u.role == "customer" and not u.is_suspended)


class IsArtist(BasePermission):
    message = "This action is only for artist accounts."

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and u.role == "artist")


class HasArtistProfile(IsArtist):
    message = "Create your artist profile first."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and hasattr(request.user, "artist_profile")


class IsDebugOrStaff(BasePermission):
    """API schema and docs: anyone in development, staff only in production."""

    message = "Available to staff only."

    def has_permission(self, request, view):
        if settings.DEBUG:
            return True
        u = request.user
        return bool(u and u.is_authenticated and u.is_staff)
