"""Admin hardening (configurable path, login rate limit, KYC document permission) and API docs access."""
import importlib
from io import BytesIO
from unittest import mock

from django.contrib.auth.models import Permission
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import clear_url_caches, reverse
from rest_framework.test import APIClient

from apps.accounts.api import tokens_for
from apps.accounts.models import User

LOGIN = "/admin/login/"


def reload_urls():
    import config.urls

    importlib.reload(config.urls)
    clear_url_caches()


class AdminUrlTests(TestCase):
    def test_default_admin_path(self):
        self.assertEqual(reverse("admin:index"), "/admin/")
        self.assertEqual(reverse("private-document", args=["kyc/1/a.pdf"]), "/admin/private/kyc/1/a.pdf")

    def test_admin_path_from_setting(self):
        try:
            with override_settings(ADMIN_URL="ops-7f3k/"):
                reload_urls()
                self.assertEqual(reverse("admin:index"), "/ops-7f3k/")
                self.assertEqual(reverse("admin:login"), "/ops-7f3k/login/")
                self.assertEqual(reverse("private-document", args=["kyc/1/a.pdf"]), "/ops-7f3k/private/kyc/1/a.pdf")
                self.assertEqual(self.client.get("/admin/").status_code, 404)
                self.assertEqual(self.client.get("/ops-7f3k/login/").status_code, 200)
        finally:
            reload_urls()


class AdminLoginRateLimitTests(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("+919000000001", "right-password-123")

    def attempt(self, password, username="+919000000001", ip="203.0.113.5"):
        return self.client.post(LOGIN, {"username": username, "password": password, "next": "/admin/"},
                                HTTP_FLY_CLIENT_IP=ip)

    def test_success_redirects(self):
        self.assertEqual(self.attempt("right-password-123").status_code, 302)

    def test_username_blocked_after_ten_failures_from_any_ip(self):
        for n in range(10):
            self.assertEqual(self.attempt("wrong", ip=f"198.51.100.{n}").status_code, 200)
        r = self.attempt("right-password-123", ip="192.0.2.1")
        self.assertEqual(r.status_code, 429)
        self.assertGreater(int(r["Retry-After"]), 0)
        # Same number typed differently is the same username.
        self.assertEqual(self.attempt("right-password-123", username="9000000001", ip="192.0.2.2").status_code, 429)

    def test_ip_blocked_after_ten_failures_for_any_username(self):
        for n in range(10):
            self.attempt("wrong", username=f"+91900000{n:04d}")
        self.assertEqual(self.attempt("right-password-123").status_code, 429)
        self.assertEqual(self.attempt("right-password-123", ip="203.0.113.6").status_code, 302)

    def test_login_page_still_loads(self):
        self.assertEqual(self.client.get(LOGIN).status_code, 200)


class PrivateDocumentTests(TestCase):
    url = "/admin/private/kyc/7/doc.pdf"

    def setUp(self):
        self.staff = User.objects.create_user("+919000000005", "staff-password-123", is_staff=True)
        storage = mock.Mock()
        storage.exists.return_value = True
        storage.open.side_effect = lambda *a: BytesIO(b"%PDF-1.4")
        patcher = mock.patch("apps.core.admin_views.private_storage", storage)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_staff_without_permission_refused(self):
        self.client.force_login(self.staff)
        self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_staff_with_permission_allowed(self):
        self.staff.user_permissions.add(Permission.objects.get(codename="view_kyc_document"))
        self.client.force_login(self.staff)
        r = self.client.get(self.url)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r["Cache-Control"], "no-store")

    def test_superuser_allowed(self):
        self.client.force_login(User.objects.create_superuser("+919000000001", "admin-password-123"))
        self.assertEqual(self.client.get(self.url).status_code, 200)

    def test_anonymous_sent_to_login(self):
        r = self.client.get(self.url)
        self.assertEqual(r.status_code, 302)
        self.assertIn("/admin/login/", r["Location"])


class ApiDocsTests(TestCase):
    def setUp(self):
        self.api = APIClient()

    def test_schema_hidden_from_anonymous_and_non_staff_in_production(self):
        self.assertIn(self.api.get("/api/v1/schema").status_code, (401, 403))
        self.assertIn(self.api.get("/api/v1/docs").status_code, (401, 403))
        user = User.objects.create_user("+919876500003")
        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens_for(user)['access']}")
        self.assertEqual(self.api.get("/api/v1/schema").status_code, 403)

    def test_staff_can_read_schema_with_jwt_or_admin_session(self):
        staff = User.objects.create_user("+919000000006", "staff-password-123", is_staff=True)
        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens_for(staff)['access']}")
        self.assertEqual(self.api.get("/api/v1/schema").status_code, 200)
        self.client.force_login(staff)
        self.assertEqual(self.client.get("/api/v1/docs").status_code, 200)

    @override_settings(DEBUG=True)
    def test_open_in_debug(self):
        self.assertEqual(self.api.get("/api/v1/schema").status_code, 200)

    def test_no_browsable_api_in_production(self):
        r = self.client.get("/api/v1/health", HTTP_ACCEPT="text/html,application/xhtml+xml,*/*;q=0.8")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r["Content-Type"].startswith("application/json"))
