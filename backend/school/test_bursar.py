"""The bursar role (PLAN Phase 5, item 1).

The bursar runs school finance and nothing else: no results, classes, timetables,
users, gallery or enquiries. Backend permissions are allowlists, so the main test
here walks EVERY API route and expects 403 for the bursar unless the route is on
the explicit allowlist below. A new endpoint is therefore closed to the bursar
until someone adds it here on purpose (finance endpoints will, in later items).
"""
import re
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.forms import modelform_factory
from django.urls import URLResolver, get_resolver
from django.utils import timezone
from rest_framework.test import APIClient

from .models import Announcement, SchoolClass, StaffProfile, StudentProfile

User = get_user_model()

METHODS = ("get", "post", "put", "patch", "delete")

# Anyone may call these (no sign-in), so they say nothing about the bursar role.
PUBLIC = {
    "api/health/",
    "api/ready/",
    "api/auth/token/",
    "api/auth/token/refresh/",
    "api/auth/token/verify/",
    "api/admissions/enquiries/",
    "api/news/",
    "api/news/<slug>/",
    "api/gallery/",
    "api/gallery/hero/",
}

# Everything the bursar may do outside finance. Anything not listed must be 403.
BURSAR_ALLOWED = {
    "api/auth/me/": {"get"},
    "api/auth/password/": {"post"},
    "api/school/me/": {"get", "patch"},
    "api/school/terms/": {"get"},
    "api/school/terms/<pk>/": {"get"},
    "api/school/subjects/": {"get"},
    "api/school/subjects/<pk>/": {"get"},
    "api/school/announcements/": {"get"},
    "api/school/announcements/<pk>/": {"get"},
    # Finance (PLAN Phase 5): the bursar runs fees and invoicing. Invoices have no
    # edit or delete route at all; they change only through lines/ and void/.
    "api/finance/fee-items/": {"get", "post"},
    "api/finance/fee-items/<pk>/": {"get", "put", "patch", "delete"},
    "api/finance/fee-structures/": {"get", "post"},
    "api/finance/fee-structures/<pk>/": {"get", "put", "patch", "delete"},
    "api/finance/fee-structures/copy/": {"post"},
    "api/finance/fee-options/": {"get", "post"},
    "api/finance/fee-options/<pk>/": {"get", "delete"},
    "api/finance/students/": {"get"},
    "api/finance/setup-status/": {"get"},
    "api/finance/invoices/": {"get"},
    "api/finance/invoices/<pk>/": {"get"},
    "api/finance/invoices/generate/": {"post"},
    "api/finance/invoices/<pk>/lines/": {"post"},
    "api/finance/invoices/<pk>/void/": {"post"},
    # Payments: recorded and voided, never edited or deleted (no put/patch/delete route).
    "api/finance/payments/": {"get", "post"},
    "api/finance/payments/<pk>/": {"get"},
    "api/finance/payments/<pk>/void/": {"post"},
    "api/finance/students/<pk>/statement/": {"get"},
    # Expenses: recorded and voided, never edited or deleted (no put/patch/delete route).
    "api/finance/expenses/": {"get", "post"},
    "api/finance/expenses/<pk>/": {"get"},
    "api/finance/expenses/<pk>/void/": {"post"},
    "api/finance/expenses/summary/": {"get"},
    # Categories: added, renamed, (de)activated; deleted only while unused.
    "api/finance/expense-categories/": {"get", "post"},
    "api/finance/expense-categories/<pk>/": {"get", "put", "patch", "delete"},
    # Reports: read only (JSON, or CSV with ?format=csv).
    "api/finance/reports/cashbook/": {"get"},
    "api/finance/reports/balances/": {"get"},
    # Deliberately NOT here: api/finance/me/statement/ and api/finance/me/receipts/ are the
    # signed-in student's own; the sweep below proves the bursar gets 403 on them.
}


def _routes(patterns, prefix=""):
    for p in patterns:
        if isinstance(p, URLResolver):
            yield from _routes(p.url_patterns, prefix + str(p.pattern))
        else:
            yield prefix + str(p.pattern)


FORMAT_SUFFIX = re.compile(r"\(\?P<format>|<(?:\w+:)?format>")


def normalise(raw: str) -> str | None:
    """Router regex -> plain path with `<pk>` / `<slug>` placeholders; None for routes the sweep skips."""
    # Skip only DRF's format-suffix twins (".json"), never a route that merely contains "format".
    # Router style: "(?P<format>...)"; path() style: "<drf_format_suffix:format>".
    if not raw.startswith("api/") or FORMAT_SUFFIX.search(raw):
        return None
    path = raw.replace("^", "").replace("$", "")
    path = re.sub(r"\(\?P<(\w+)>[^)]*\)", r"<\1>", path)
    return re.sub(r"<(?:\w+:)?(\w+)>", r"<\1>", path)


def api_routes() -> list[str]:
    """Every /api/ route, normalised."""
    return sorted({p for raw in _routes(get_resolver().url_patterns) if (p := normalise(raw))})


def concrete(path: str) -> str:
    return "/" + path.replace("<pk>", "1").replace("<slug>", "x")


def client_for(user):
    c = APIClient()
    c.force_authenticate(user)
    return c


@pytest.fixture
def w(db):
    class W:
        pass

    x = W()
    x.bursar = User.objects.create_user(username="BURSAR-1", password="pw-not-real-123", role="bursar",
                                        first_name="Testbursar")
    x.admin = User.objects.create_user(username="ADMIN-1", password="pw-not-real-123", role="admin")
    x.superuser = User.objects.create_superuser(username="SUPER-1", password="pw-not-real-123")
    x.teacher = User.objects.create_user(username="STAFF-T", password="pw-not-real-123", role="staff")
    x.student = User.objects.create_user(username="TEST-A", password="pw-not-real-123", role="student")
    x.cls = SchoolClass.objects.create(name="Grade 4 Blue", grade="grade-4", year=2026)
    StudentProfile.objects.create(user=x.student, school_class=x.cls)
    now = timezone.now()
    x.school_wide = Announcement.objects.create(author=x.admin, title="Fees due", body="Pay by Friday.",
                                                published_at=now - timedelta(hours=1))
    x.class_only = Announcement.objects.create(author=x.teacher, school_class=x.cls, title="Grade 4 trip",
                                               body="Bring lunch.", published_at=now - timedelta(hours=1))
    x.scheduled = Announcement.objects.create(author=x.admin, title="Next term", body="Later.",
                                              published_at=now + timedelta(days=3))
    return x


def test_route_list_is_discovered():
    routes = api_routes()
    # Guards the walker itself: if it silently found nothing, the sweep below would prove nothing.
    for expected in ("api/school/results/", "api/school/results/grid/", "api/admin/users/<pk>/reset-password/",
                     "api/admin/media/<pk>/", "api/school/fees/"):
        assert expected in routes
    stale = (PUBLIC | set(BURSAR_ALLOWED)) - set(routes)
    assert not stale, f"allowlist names routes that no longer exist: {stale}"


@pytest.mark.parametrize("raw, expected", [
    # Routes that merely contain "format" are swept like any other (they once slipped through).
    ("api/finance/^fee-formats/$", "api/finance/fee-formats/"),
    ("api/school/information/", "api/school/information/"),
    ("api/finance/^invoices/(?P<pk>[^/.]+)/$", "api/finance/invoices/<pk>/"),
    ("api/news/<slug:slug>/", "api/news/<slug>/"),
    # DRF's ".json" suffix twins and non-API routes are skipped.
    ("api/school/^terms\\.(?P<format>[a-z0-9]+)/?$", None),
    ("api/health<drf_format_suffix:format>", None),
    ("admin/login/", None),
])
def test_route_normalising(raw, expected):
    assert normalise(raw) == expected


def test_bursar_is_refused_everywhere_not_on_its_allowlist(w):
    c = client_for(w.bursar)
    leaks = []
    for path in api_routes():
        if path in PUBLIC:
            continue
        allowed = BURSAR_ALLOWED.get(path, set())
        # On a route the bursar may use, a method with no handler answers 405: nothing runs.
        # Every other route must refuse the role itself (403), before any handler or lookup.
        refusals = {403, 405} if path in BURSAR_ALLOWED else {403}
        for method in METHODS:
            if method in allowed:
                continue
            res = getattr(c, method)(concrete(path), {}, format="json")
            if res.status_code not in refusals:
                leaks.append(f"{method.upper()} {concrete(path)} -> {res.status_code}")
    assert not leaks, "bursar reached endpoints outside its allowlist:\n" + "\n".join(leaks)


@pytest.mark.parametrize("path", ["/api/school/results/", "/api/school/classes/", "/api/school/timetable/",
                                  "/api/school/fees/", "/api/admin/users/", "/api/admin/media/",
                                  "/api/admin/overview/", "/api/admin/enquiries/"])
def test_bursar_cannot_read_school_or_admin_data(w, path):
    # The sweep covers these too; named here so a failure reads plainly.
    assert client_for(w.bursar).get(path).status_code == 403


def test_bursar_signs_in_and_is_routed_by_role(w):
    res = APIClient().post("/api/auth/token/", {"username": "BURSAR-1", "password": "pw-not-real-123"}, format="json")
    assert res.status_code == 200
    assert res.json()["role"] == "bursar"


def test_bursar_sees_only_published_school_wide_announcements(w):
    res = client_for(w.bursar).get("/api/school/announcements/")
    assert res.status_code == 200
    assert [a["id"] for a in res.json()] == [w.school_wide.id]
    # Class announcements are not found, not just hidden from the list.
    assert client_for(w.bursar).get(f"/api/school/announcements/{w.class_only.id}/").status_code == 404
    assert client_for(w.bursar).get(f"/api/school/announcements/{w.scheduled.id}/").status_code == 404


def test_bursar_cannot_post_or_change_announcements(w):
    c = client_for(w.bursar)
    assert c.post("/api/school/announcements/", {"title": "x", "body": "y"}, format="json").status_code == 403
    url = f"/api/school/announcements/{w.school_wide.id}/"
    assert c.patch(url, {"title": "changed"}, format="json").status_code == 403
    assert c.delete(url).status_code == 403
    w.school_wide.refresh_from_db()
    assert w.school_wide.title == "Fees due"


def test_bursar_profile_and_own_contact_details(w):
    StaffProfile.objects.create(user=w.bursar, staff_number="BUR-01", phone="0700 000 001")
    c = client_for(w.bursar)
    me = c.get("/api/school/me/").json()
    assert me["role"] == "bursar"
    assert me["details"] == {"staff_number": "BUR-01", "phone": "0700 000 001"}
    assert "school_class" not in me and "assignments" not in me

    res = c.patch("/api/school/me/", {"email": "Bursar@Example.TEST", "phone": "0711 222 333"}, format="json")
    assert res.status_code == 200
    assert res.json()["email"] == "Bursar@example.test"
    assert res.json()["details"]["phone"] == "0711 222 333"
    # Office-managed fields stay office-managed.
    assert c.patch("/api/school/me/", {"staff_number": "HACK"}, format="json").status_code == 400
    assert c.patch("/api/school/me/", {"role": "admin"}, format="json").status_code == 400
    w.bursar.refresh_from_db()
    assert w.bursar.role == "bursar"
    assert StaffProfile.objects.get(user=w.bursar).staff_number == "BUR-01"


def test_bursar_without_profile_gets_blank_details(w):
    me = client_for(w.bursar).get("/api/school/me/").json()
    assert me["details"] == {"staff_number": "", "phone": ""}


def test_superuser_creates_a_bursar_with_office_details(w):
    # Superuser only since 2026-12-25 (adminapi/account_rules.py); admins keep editing details.
    c = client_for(w.superuser)
    res = c.post("/api/admin/users/", {"username": "BURSAR-2", "first_name": "Ann", "role": "bursar",
                                       "staff_number": "BUR-02", "phone": "0722 000 002"}, format="json")
    assert res.status_code == 201, res.json()
    body = res.json()
    assert body["role"] == "bursar" and body["password"]
    assert (body["staff_number"], body["phone"]) == ("BUR-02", "0722 000 002")

    listed = c.get("/api/admin/users/?role=bursar").json()
    assert {u["username"] for u in listed} == {"BURSAR-1", "BURSAR-2"}

    new = User.objects.get(username="BURSAR-2")
    res = client_for(w.admin).patch(f"/api/admin/users/{new.id}/", {"phone": "0733 000 003"}, format="json")
    assert res.status_code == 200 and res.json()["phone"] == "0733 000 003"


def test_bursar_gets_no_student_details_or_class(w):
    c = client_for(w.superuser)
    res = c.post("/api/admin/users/", {"username": "BURSAR-3", "first_name": "Bo", "role": "bursar",
                                       "school_class": w.cls.id, "guardian_name": "Someone"}, format="json")
    assert res.status_code == 400 and "school_class" in res.json()
    res = c.post("/api/admin/users/", {"username": "BURSAR-3", "first_name": "Bo", "role": "bursar",
                                       "guardian_name": "Someone"}, format="json")
    assert res.status_code == 400 and "guardian_name" in res.json()
    assert not User.objects.filter(username="BURSAR-3").exists()


def test_staff_numbers_are_unique_across_staff_and_bursars(w):
    StaffProfile.objects.create(user=w.teacher, staff_number="EMP-9")
    res = client_for(w.superuser).post("/api/admin/users/", {"username": "BURSAR-4", "first_name": "Cy", "role": "bursar",
                                                             "staff_number": "emp-9"}, format="json")
    assert res.status_code == 400 and "staff_number" in res.json()


def test_staff_profile_allows_bursar_but_not_students(w):
    StaffProfile(user=w.bursar).clean()
    with pytest.raises(ValidationError):
        StaffProfile(user=w.student).clean()


def test_django_admin_can_attach_a_staff_profile_to_a_bursar(w):
    # The Django admin uses a ModelForm, which also enforces the field's limit_choices_to.
    Form = modelform_factory(StaffProfile, fields=("user", "staff_number", "phone"))
    assert Form({"user": w.bursar.pk, "staff_number": "BUR-9", "phone": ""}).is_valid()
    assert not Form({"user": w.student.pk, "staff_number": "X-1", "phone": ""}).is_valid()


def test_role_filter_ignores_unknown_roles(w):
    listed = client_for(w.admin).get("/api/admin/users/?role=superhero").json()
    assert len(listed) == User.objects.count()
