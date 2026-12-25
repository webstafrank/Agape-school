"""Report routes (/api/finance/reports/...). Bursar and admin read; nobody writes; everyone else 403.

Each report is JSON by default and a CSV download with `?format=csv` (DRF's format override).
The CSV is built from the same dict as the JSON, so the two can never disagree.
"""
import csv
import io
from datetime import date
from decimal import Decimal

from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.renderers import BaseRenderer, JSONRenderer
from rest_framework.response import Response
from rest_framework.views import APIView

from school.models import Term

from . import reports
from .views import FinanceView, date_param

SCHOOL = "Sindo Agape Education Center"
# A spreadsheet treats a cell starting with one of these as a formula (CSV injection). Student
# names, payees and references are typed by people, so any text cell starting with one gets a
# leading apostrophe. Money is passed as Decimal and never touched, so "-1500.00" stays a number.
FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


def safe_cell(value):
    if value is None:
        return ""
    if isinstance(value, (Decimal, int, date)):
        return str(value)
    text = str(value)
    return "'" + text if text.startswith(FORMULA_STARTS) else text


class CSVRenderer(BaseRenderer):
    """Renders a list of rows (lists) as CSV, UTF-8 with a BOM so Excel reads the accents right."""

    media_type = "text/csv"
    format = "csv"
    charset = "utf-8"

    def render(self, data, accepted_media_type=None, renderer_context=None):
        buf = io.StringIO()
        writer = csv.writer(buf, lineterminator="\r\n")
        for row in data:
            writer.writerow([safe_cell(c) for c in row])
        return ("﻿" + buf.getvalue()).encode("utf-8")


def D(value: str) -> Decimal:
    return Decimal(value)


class ReportView(FinanceView, APIView):
    renderer_classes = (JSONRenderer, CSVRenderer)
    http_method_names = ("get", "head", "options")

    def finalize_response(self, request, response, *args, **kwargs):
        # Errors are always JSON, even when a CSV was asked for: the CSV renderer takes rows only.
        if response.status_code >= 400 and getattr(request, "accepted_renderer", None) is not None \
                and request.accepted_renderer.format == "csv":
            request.accepted_renderer = JSONRenderer()
            request.accepted_media_type = JSONRenderer.media_type
        return super().finalize_response(request, response, *args, **kwargs)

    def wants_csv(self, request) -> bool:
        return getattr(request, "accepted_renderer", None) is not None and request.accepted_renderer.format == "csv"

    def term_param(self):
        term_id = self.int_param("term")
        if term_id is None:
            return reports.default_term(timezone.localdate())
        term = Term.objects.filter(pk=term_id).first()
        if term is None:
            raise ValidationError({"term": "No term with that id."})
        return term

    @staticmethod
    def csv_response(rows, filename):
        return Response(rows, headers={"Content-Disposition": f'attachment; filename="{filename}"'})


class CashbookView(ReportView):
    """GET reports/cashbook/?period=day|week|month|term|year&date=YYYY-MM-DD (or &term=<id>).

    Money in (payments by method), money out (expenses by category and method), net, and the
    breakdown one unit down. `period=day` also lists every transaction.
    """

    def get(self, request):
        kind = request.query_params.get("period") or "month"
        if kind not in reports.PERIODS:
            raise ValidationError({"period": f'Unknown period "{kind}". Use one of: {", ".join(reports.PERIODS)}.'})
        anchor = date_param(request, "date")
        term = self.term_param() if kind == "term" else None
        try:
            period = reports.period_for(kind, anchor=anchor, term=term, today=timezone.localdate())
        except reports.PeriodError as exc:
            raise ValidationError({exc.field: str(exc)}) from exc
        data = reports.cashbook(period)
        if not self.wants_csv(request):
            return Response(data)
        return self.csv_response(cashbook_rows(data), f"payments-expenses-{data['period']}-{data['start']}.csv")


def cashbook_rows(data) -> list:
    mi, mo = data["money_in"], data["money_out"]
    rows = [
        [f"{SCHOOL}: payments and expenses"],
        ["Period", data["label"], "From", data["start"], "To", data["end"]],
        [],
        ["Money in", D(mi["total"]), f"{mi['count']} payments"],
        *[["", m["label"], D(m["total"]), m["count"]] for m in mi["by_method"]],
        ["Money out", D(mo["total"]), f"{mo['count']} expenses"],
        *[["", c["name"], D(c["total"]), c["count"]] for c in mo["by_category"]],
        ["Net (money in minus money out)", D(data["net"])],
    ]
    ob = data["opening_balances"]
    if ob["count"]:
        rows.append(["Opening balances (migrated, not money in)", D(ob["total"]), ob["count"]])
    rows += [[], ["Breakdown", "From", "To", "Money in", "Money out", "Net"]]
    rows += [[b["label"], b["start"], b["end"], D(b["money_in"]), D(b["money_out"]), D(b["net"])]
             for b in data["breakdown"]]
    rows.append(["Total", data["start"], data["end"], D(mi["total"]), D(mo["total"]), D(data["net"])])
    if data["transactions"] is not None:
        rows += [[], ["Date", "Type", "Number", "Student or payee", "Admission no.", "Category", "Method",
                      "Reference", "Money in", "Money out", "Status"]]
        for t in data["transactions"]:
            status = "Void" if t["voided"] else ("Opening balance" if t["opening_balance"] else "")
            counts = not t["voided"] and not t["opening_balance"]
            rows.append([
                t["date"], "Payment" if t["kind"] == "payment" else "Expense", t["number"], t["party"],
                t["admission_no"], t["detail"], t["method_label"], t["reference"],
                # Void and opening-balance rows carry their amount in the Status column, never in
                # the money columns, so summing a money column gives the total above.
                D(t["money_in"]) if counts and t["money_in"] else None,
                D(t["money_out"]) if counts and t["money_out"] else None,
                f"{status} {t['money_in'] or t['money_out']}" if status else "",
            ])
    return rows


class BalancesView(ReportView):
    """GET reports/balances/?term=<id>&grade=&school_class=&status=owing|arrears|credit|clear&q=&sort=balance|arrears|name|class.

    Every student fee account as at now, seen from one term: billed and paid this term, this
    term's balance, arrears (older terms), credit and the account balance. Defaults to the
    current term.
    """

    def get(self, request):
        term = self.term_param()
        if term is None:
            raise ValidationError({"term": "No terms yet. Add a term before reporting balances."})
        sort = request.query_params.get("sort") or "balance"
        if sort not in reports.BALANCE_SORTS:
            raise ValidationError({"sort": f'Unknown sort "{sort}". Use one of: {", ".join(reports.BALANCE_SORTS)}.'})
        status = request.query_params.get("status") or ""
        if status and status not in reports.STATUS_TESTS:
            raise ValidationError({"status": f'Unknown status "{status}". Use one of: {", ".join(reports.STATUS_TESTS)}.'})
        q = request.query_params.get("q") or ""
        if len(q) > 100:
            raise ValidationError({"q": "Search with at most 100 characters."})
        # PostgreSQL text cannot hold NUL: icontains with one is a DataError (500), so refuse
        # control characters up front (critic round 1, M1). Tabs and the like are blanks anyway.
        if any(ord(ch) < 32 and ch not in "\t\n\r" or ord(ch) == 127 for ch in q):
            raise ValidationError({"q": "Search with letters, digits and spaces only."})
        data = reports.balances(term, grade=self.grade_param(), school_class=self.int_param("school_class"),
                                status=status, q=q, sort=sort)
        data["as_at"] = timezone.localdate()
        if not self.wants_csv(request):
            return Response(data)
        slug = f"{term.year}-{term.name}"
        return self.csv_response(balances_rows(data), f"balances-arrears-{slug}.csv")


def balances_rows(data) -> list:
    t, s = data["term"], data["summary"]
    rows = [
        [f"{SCHOOL}: fee balances and arrears"],
        ["Term", t["label"], "As at", data["as_at"]],
        ["Arrears are amounts still owed on invoices of terms before this one. A negative balance is credit."],
        [],
        ["Admission no.", "Student", "Class", "Status", f"Billed {t['label']}", "Paid", "Term balance",
         "Arrears", "Later terms", "Credit", "Balance"],
    ]
    for r in data["rows"]:
        cls = r["school_class"]
        rows.append([
            r["student"]["admission_no"], r["student"]["name"], cls["name"] if cls else "No class",
            "Active" if r["student"]["is_active"] else "Left", D(r["billed"]), D(r["paid"]),
            D(r["term_outstanding"]), D(r["arrears"]), D(r["later"]), D(r["credit"]), D(r["balance"]),
        ])
    rows.append(["Total", f"{s['students']} students", "", "", D(s["billed"]), D(s["paid"]),
                 D(s["term_outstanding"]), D(s["arrears"]), D(s["later"]), D(s["credit"]), D(s["balance"])])
    return rows
