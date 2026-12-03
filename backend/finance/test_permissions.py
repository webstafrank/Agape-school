"""Finance permission matrix, swept over every /api/finance/ route and method.

bursar: full access. admin: read-only (every write is 403). staff and students: 403 on
everything, including OPTIONS and HEAD. Signed-out: 401. New routes are picked up
automatically, so a later endpoint cannot ship without falling under these rules.
"""
import pytest
from rest_framework.test import APIClient

from school.test_bursar import api_routes

from .conftest import client_for
from .models import FeeStructure, Invoice

ALL_METHODS = ("get", "head", "options", "post", "put", "patch", "delete")
WRITES = ("post", "put", "patch", "delete")


def finance_routes():
    return [p for p in api_routes() if p.startswith("api/finance/")]


def call(client, method, path):
    return getattr(client, method)(path, {}, format="json") if method in WRITES else getattr(client, method)(path)


def test_finance_routes_are_discovered():
    assert set(finance_routes()) == {
        "api/finance/fee-items/", "api/finance/fee-items/<pk>/",
        "api/finance/fee-structures/", "api/finance/fee-structures/<pk>/", "api/finance/fee-structures/copy/",
        "api/finance/fee-options/", "api/finance/fee-options/<pk>/", "api/finance/students/",
        "api/finance/setup-status/",
        "api/finance/invoices/", "api/finance/invoices/<pk>/", "api/finance/invoices/generate/",
        "api/finance/invoices/<pk>/lines/", "api/finance/invoices/<pk>/void/",
    }


def real_path(school, path):
    """Point <pk> at a real object so a 403 can't be a disguised 404."""
    pk = {
        "fee-items": school.tuition.pk,
        "fee-structures": FeeStructure.objects.first().pk,
        "fee-options": school.opt.pk,
        "invoices": Invoice.objects.first().pk,
        "students": None,  # list-only route, no <pk>
        "setup-status": None,
    }[path.split("/")[2]]
    if path == "api/finance/setup-status/":
        return f"/{path}?term={school.t1.pk}"  # a real term, so a 403 can't be a disguised 400
    return "/" + path.replace("<pk>", str(pk))


@pytest.fixture
def seeded(school):
    school.opt = school.opt_in(school.amy, school.lunch)
    Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar)
    return school


@pytest.mark.parametrize("role", ["teacher", "amy"])
def test_staff_and_students_are_refused_every_finance_route_and_method(seeded, role):
    c = client_for(getattr(seeded, role))
    leaks = [f"{m.upper()} {path} -> {res.status_code}"
             for path in finance_routes() for m in ALL_METHODS
             if (res := call(c, m, real_path(seeded, path))).status_code != 403]
    assert not leaks, "\n".join(leaks)


def test_signed_out_callers_get_401_everywhere(seeded):
    c = APIClient()
    leaks = [f"{m.upper()} {path} -> {res.status_code}"
             for path in finance_routes() for m in ALL_METHODS
             if (res := call(c, m, real_path(seeded, path))).status_code != 401]
    assert not leaks, "\n".join(leaks)


def test_admin_is_refused_every_finance_write(seeded):
    c = client_for(seeded.admin)
    before = (Invoice.objects.count(), FeeStructure.objects.count())
    leaks = [f"{m.upper()} {path} -> {res.status_code}"
             for path in finance_routes() for m in WRITES
             if (res := call(c, m, real_path(seeded, path))).status_code != 403]
    assert not leaks, "\n".join(leaks)
    assert (Invoice.objects.count(), FeeStructure.objects.count()) == before
    assert not Invoice.objects.filter(voided_at__isnull=False).exists()


def test_admin_reads_all_finance_data(seeded):
    c = client_for(seeded.admin)
    readable = [p for p in finance_routes() if not p.endswith(("copy/", "generate/", "lines/", "void/"))]
    for path in readable:
        res = c.get(real_path(seeded, path))
        assert res.status_code == 200, (path, res.status_code)
    invoices = c.get("/api/finance/invoices/").json()
    assert len(invoices) == 3 and invoices[0]["total"]


def test_bursar_can_use_every_finance_route(seeded):
    # The bursar is the one role with full access. Every route answers something other than 403/401.
    c = client_for(seeded.bursar)
    for path in finance_routes():
        res = c.get(real_path(seeded, path)) if not path.endswith(("copy/", "generate/", "lines/", "void/")) \
            else c.post(real_path(seeded, path), {}, format="json")
        assert res.status_code not in (401, 403), (path, res.status_code)


def test_django_admin_shows_invoices_and_lines_read_only(seeded, rf):
    from django.contrib import admin

    from .models import InvoiceLine

    superuser = type(seeded.admin).objects.create_superuser(username="root", password="pw-not-real-123")
    request = rf.get("/admin/")
    request.user = superuser
    inv = Invoice.objects.first()
    for model, obj in ((Invoice, inv), (InvoiceLine, inv.lines.first())):
        model_admin = admin.site._registry[model]
        assert not model_admin.has_add_permission(request)
        assert not model_admin.has_change_permission(request, obj)
        assert not model_admin.has_delete_permission(request, obj)
    # A locked fee-table row cannot be deleted from Django admin either.
    fee_admin = admin.site._registry[FeeStructure]
    locked = FeeStructure.objects.get(term=seeded.t1, grade="grade-4", fee_item=seeded.tuition)
    unlocked = FeeStructure.objects.get(term=seeded.t1, grade="pp1")
    assert not fee_admin.has_delete_permission(request, locked)
    assert fee_admin.has_delete_permission(request, unlocked)
