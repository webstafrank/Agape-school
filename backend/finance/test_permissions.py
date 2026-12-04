"""Finance permission matrix, swept over every /api/finance/ route and method.

bursar: full access. admin: read-only (every write is 403). staff: 403 on everything,
including OPTIONS and HEAD. students: 403 on every bursar route; on the student-only `me/`
routes they read their own rows (writes 405) and everyone else gets 403. Signed-out: 401.
New routes are picked up automatically, so a later endpoint cannot ship without falling
under these rules.
"""
import pytest
from rest_framework.test import APIClient

from school.test_bursar import api_routes

from .conftest import client_for
from .models import FeeStructure, Invoice, Payment

ALL_METHODS = ("get", "head", "options", "post", "put", "patch", "delete")
WRITES = ("post", "put", "patch", "delete")
READS = ("get", "head", "options")
ACTIONS = ("copy/", "generate/", "lines/", "void/")


def finance_routes():
    return [p for p in api_routes() if p.startswith("api/finance/")]


def student_routes():
    """The signed-in student's own statement and receipts. Nobody else may call them."""
    return [p for p in finance_routes() if p.startswith("api/finance/me/")]


def bursar_routes():
    return [p for p in finance_routes() if not p.startswith("api/finance/me/")]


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
        "api/finance/payments/", "api/finance/payments/<pk>/", "api/finance/payments/<pk>/void/",
        "api/finance/students/<pk>/statement/",
        "api/finance/me/statement/", "api/finance/me/receipts/", "api/finance/me/receipts/<pk>/",
    }
    assert set(student_routes()) == {"api/finance/me/statement/", "api/finance/me/receipts/",
                                     "api/finance/me/receipts/<pk>/"}


def real_path(school, path):
    """Point <pk> at a real object so a 403 can't be a disguised 404."""
    segment = path.split("/")[2]
    if path == "api/finance/setup-status/":
        return f"/{path}?term={school.t1.pk}"  # a real term, so a 403 can't be a disguised 400
    if path == "api/finance/students/<pk>/statement/":
        return f"/api/finance/students/{school.amy.pk}/statement/"
    if path == "api/finance/me/receipts/<pk>/":
        return f"/api/finance/me/receipts/{school.amy_payment.pk}/"
    pk = {
        "fee-items": school.tuition.pk,
        "fee-structures": FeeStructure.objects.first().pk,
        "fee-options": school.opt.pk,
        "invoices": Invoice.objects.first().pk,
        "payments": school.amy_payment.pk,
        "students": None,  # list-only route, no <pk>
        "me": None,
    }[segment]
    return "/" + path.replace("<pk>", str(pk))


@pytest.fixture
def seeded(school):
    school.opt = school.opt_in(school.amy, school.lunch)
    Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar)
    school.amy_payment = Payment.objects.create(student=school.amy, amount="5000.00", method="cash",
                                                received_by=school.bursar)
    return school


def refusals(client, routes, methods, school, expected):
    return [f"{m.upper()} {path} -> {res.status_code}"
            for path in routes for m in methods
            if (res := call(client, m, real_path(school, path))).status_code != expected]


def test_staff_are_refused_every_finance_route_and_method(seeded):
    leaks = refusals(client_for(seeded.teacher), finance_routes(), ALL_METHODS, seeded, 403)
    assert not leaks, "\n".join(leaks)


def test_students_are_refused_every_bursar_route_and_method(seeded):
    leaks = refusals(client_for(seeded.amy), bursar_routes(), ALL_METHODS, seeded, 403)
    assert not leaks, "\n".join(leaks)


@pytest.mark.parametrize("role", ["bursar", "admin", "teacher"])
def test_only_students_reach_the_me_routes(seeded, role):
    # The bursar and admin read statements through students/<id>/statement/ instead.
    leaks = refusals(client_for(getattr(seeded, role)), student_routes(), ALL_METHODS, seeded, 403)
    assert not leaks, "\n".join(leaks)


def test_students_read_their_me_routes_and_cannot_write_to_them(seeded):
    c = client_for(seeded.amy)
    assert not refusals(c, student_routes(), READS, seeded, 200)
    leaks = refusals(c, student_routes(), WRITES, seeded, 405)
    assert not leaks, "\n".join(leaks)
    assert not Payment.objects.filter(voided_at__isnull=False).exists()


def test_signed_out_callers_get_401_everywhere(seeded):
    leaks = refusals(APIClient(), finance_routes(), ALL_METHODS, seeded, 401)
    assert not leaks, "\n".join(leaks)


def test_admin_is_refused_every_finance_write(seeded):
    c = client_for(seeded.admin)
    before = (Invoice.objects.count(), FeeStructure.objects.count(), Payment.objects.count())
    leaks = refusals(c, bursar_routes(), WRITES, seeded, 403)
    assert not leaks, "\n".join(leaks)
    # Real payloads too, not just empty bodies: still 403, nothing written.
    assert c.post("/api/finance/payments/", {"student": seeded.amy.pk, "amount": "100.00", "method": "cash"},
                  format="json").status_code == 403
    assert c.post(f"/api/finance/payments/{seeded.amy_payment.pk}/void/", {"reason": "test"},
                  format="json").status_code == 403
    assert (Invoice.objects.count(), FeeStructure.objects.count(), Payment.objects.count()) == before
    assert not Invoice.objects.filter(voided_at__isnull=False).exists()
    assert not Payment.objects.filter(voided_at__isnull=False).exists()


def test_admin_reads_all_finance_data(seeded):
    c = client_for(seeded.admin)
    readable = [p for p in bursar_routes() if not p.endswith(ACTIONS)]
    for path in readable:
        res = c.get(real_path(seeded, path))
        assert res.status_code == 200, (path, res.status_code)
    invoices = c.get("/api/finance/invoices/").json()
    assert len(invoices) == 3 and invoices[0]["total"]
    assert c.get("/api/finance/payments/").json()[0]["receipt_number"] == seeded.amy_payment.receipt_number


def test_bursar_can_use_every_finance_route(seeded):
    # The bursar is the one role with full access. Every route answers something other than 403/401.
    c = client_for(seeded.bursar)
    for path in bursar_routes():
        res = c.get(real_path(seeded, path)) if not path.endswith(ACTIONS) \
            else c.post(real_path(seeded, path), {}, format="json")
        assert res.status_code not in (401, 403), (path, res.status_code)


def test_django_admin_shows_finance_records_read_only(seeded, rf):
    from django.contrib import admin

    from .models import InvoiceLine, MigratedFeeRecord

    superuser = type(seeded.admin).objects.create_superuser(username="root", password="pw-not-real-123")
    request = rf.get("/admin/")
    request.user = superuser
    inv = Invoice.objects.first()
    for model, obj in ((Invoice, inv), (InvoiceLine, inv.lines.first()), (Payment, seeded.amy_payment),
                       (MigratedFeeRecord, None)):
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
