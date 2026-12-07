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
from .models import Expense, ExpenseCategory, FeeStructure, Invoice, Payment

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


def expense_routes():
    """Expenses are school spending: never student-visible, not even the student's own anything."""
    return [p for p in finance_routes() if p.startswith(("api/finance/expenses/", "api/finance/expense-categories/"))]


def report_routes():
    return [p for p in finance_routes() if p.startswith("api/finance/reports/")]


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
        "api/finance/expenses/", "api/finance/expenses/<pk>/", "api/finance/expenses/<pk>/void/",
        "api/finance/expenses/summary/",
        "api/finance/expense-categories/", "api/finance/expense-categories/<pk>/",
        "api/finance/reports/cashbook/", "api/finance/reports/balances/",
        "api/finance/me/statement/", "api/finance/me/receipts/", "api/finance/me/receipts/<pk>/",
    }
    assert set(expense_routes()) == {
        "api/finance/expenses/", "api/finance/expenses/<pk>/", "api/finance/expenses/<pk>/void/",
        "api/finance/expenses/summary/",
        "api/finance/expense-categories/", "api/finance/expense-categories/<pk>/",
    }
    assert set(student_routes()) == {"api/finance/me/statement/", "api/finance/me/receipts/",
                                     "api/finance/me/receipts/<pk>/"}


def real_path(school, path):
    """Point <pk> at a real object so a 403 can't be a disguised 404."""
    segment = path.split("/")[2]
    if path == "api/finance/setup-status/":
        return f"/{path}?term={school.t1.pk}"  # a real term, so a 403 can't be a disguised 400
    if path == "api/finance/reports/cashbook/":
        return f"/{path}?period=term&term={school.t1.pk}"
    if path == "api/finance/reports/balances/":
        return f"/{path}?term={school.t1.pk}"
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
        "expenses": school.expense.pk,
        "expense-categories": school.category.pk,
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
    # An unused category, so a DELETE that slipped through would actually delete it.
    school.category = ExpenseCategory.objects.create(name="Permission sweep")
    used = ExpenseCategory.objects.create(name="Sweep used")
    school.expense = Expense.objects.create(category=used, amount="1200.00", method="cash", payee="Juma Hardware",
                                            description="Padlocks", recorded_by=school.bursar)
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


def expense_writes(school):
    """Real, valid payloads for every expense write, so a 403 cannot be a disguised 400."""
    e, cat = school.expense.pk, school.category.pk
    return [
        ("post", "/api/finance/expenses/", {"category": school.expense.category_id, "amount": "100.00",
                                            "method": "cash", "payee": "P", "description": "D"}),
        ("post", f"/api/finance/expenses/{e}/void/", {"reason": "test"}),
        ("post", "/api/finance/expense-categories/", {"name": "Sneaky"}),
        ("patch", f"/api/finance/expense-categories/{cat}/", {"name": "Renamed", "is_active": False}),
        ("put", f"/api/finance/expense-categories/{cat}/", {"name": "Renamed", "is_active": False}),
        ("delete", f"/api/finance/expense-categories/{cat}/", {}),
    ]


def expense_state():
    return (list(Expense.objects.values_list("id", "voided_at")),
            list(ExpenseCategory.objects.order_by("id").values_list("id", "name", "is_active")))


@pytest.mark.parametrize("role", ["admin", "teacher", "amy"])
def test_only_the_bursar_writes_expenses_even_with_real_payloads(seeded, role):
    c = client_for(getattr(seeded, role))
    before = expense_state()
    for method, path, body in expense_writes(seeded):
        res = getattr(c, method)(path, body, format="json")
        assert res.status_code == 403, (role, method, path, res.status_code)
    assert expense_state() == before


def test_the_bursar_writes_expenses_with_the_same_payloads(seeded):
    c = client_for(seeded.bursar)
    expected = [201, 200, 201, 200, 200, 204]
    got = [getattr(c, m)(p, b, format="json").status_code for m, p, b in expense_writes(seeded)]
    assert got == expected


def test_students_never_see_expenses(seeded):
    """Expenses are never student-visible: every expense route and method is 403 for a student
    (the sweep above covers this too; named here so a failure reads plainly)."""
    leaks = refusals(client_for(seeded.amy), expense_routes(), ALL_METHODS, seeded, 403)
    assert not leaks, "\n".join(leaks)


def test_reports_are_read_only_for_everyone(seeded):
    """No role writes to a report: admin 403 (read-only rule), bursar 405 (no write handler)."""
    assert set(report_routes()) == {"api/finance/reports/cashbook/", "api/finance/reports/balances/"}
    assert not refusals(client_for(seeded.admin), report_routes(), WRITES, seeded, 403)
    assert not refusals(client_for(seeded.bursar), report_routes(), WRITES, seeded, 405)
    for role in ("bursar", "admin"):
        assert not refusals(client_for(getattr(seeded, role)), report_routes(), ("get",), seeded, 200)


@pytest.mark.parametrize("role", ["amy", "teacher"])
def test_the_sweep_catches_a_loosened_report_permission(seeded, monkeypatch, role):
    from rest_framework.permissions import IsAuthenticated

    from . import report_views

    client = client_for(getattr(seeded, role))
    assert not refusals(client, report_routes(), READS, seeded, 403)  # sound as built
    monkeypatch.setattr(report_views.ReportView, "permission_classes", (IsAuthenticated,))
    assert refusals(client, report_routes(), READS, seeded, 403), "reports loosened, yet the sweep saw no leak"


# Mutation checks: loosen the expense views' permissions the way a careless edit would, and
# prove the sweep notices. If one of these starts failing, the sweep has gone blind.


@pytest.mark.parametrize("view_name", ["ExpenseViewSet", "ExpenseCategoryViewSet"])
@pytest.mark.parametrize("role, methods", [("amy", ALL_METHODS), ("teacher", ALL_METHODS), ("admin", WRITES)])
def test_the_sweep_catches_a_loosened_expense_permission(seeded, monkeypatch, view_name, role, methods):
    from rest_framework.permissions import IsAuthenticated

    from . import views

    view = getattr(views, view_name)
    prefix = "api/finance/expenses/" if view_name == "ExpenseViewSet" else "api/finance/expense-categories/"
    routes = [p for p in expense_routes() if p.startswith(prefix)]
    client = client_for(getattr(seeded, role))
    assert not refusals(client, routes, methods, seeded, 403)  # sound as built
    monkeypatch.setattr(view, "permission_classes", (IsAuthenticated,))
    assert refusals(client, routes, methods, seeded, 403), f"{view_name} loosened, yet the sweep saw no leak"


def test_the_sweep_catches_a_dropped_admin_read_only_rule(seeded, monkeypatch):
    from rest_framework.permissions import IsAuthenticated

    from school.permissions import RoleIn

    from . import views

    for view in (views.ExpenseViewSet, views.ExpenseCategoryViewSet):
        monkeypatch.setattr(view, "permission_classes", (IsAuthenticated, RoleIn))  # AdminReadOnly forgotten
    assert refusals(client_for(seeded.admin), expense_routes(), WRITES, seeded, 403)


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
                       (MigratedFeeRecord, None), (Expense, seeded.expense)):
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
    # A category an expense uses cannot be deleted from Django admin; an unused one can.
    category_admin = admin.site._registry[ExpenseCategory]
    assert not category_admin.has_delete_permission(request, seeded.expense.category)
    assert category_admin.has_delete_permission(request, seeded.category)
    assert category_admin.actions is None
