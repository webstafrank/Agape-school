"""Finance reports: the cashbook (payments and expenses by period) and student balances & arrears.

Pure-ish functions over the database; the views (finance/report_views.py) only parse input,
call these and render JSON or CSV. Owner decisions (2026-12-06):

  - Periods: day, week, month, term, year. Weeks run Monday to Sunday. A term is the term's own
    start_date..end_date; a year is 1 January..31 December. Every range is inclusive.
  - Breakdown is the next unit down: a day lists each payment and expense; a week and a month
    are split per day; a term per Monday-start week (the first and last weeks clipped to the
    term); a year per month. Bucket totals add up exactly to the period totals.
  - Money in is non-void payments by `paid_on`. Migrated opening balances (FeeRecord money
    recorded before finance existed) were not received in any period, so they are reported on
    their own line and never counted as money in. Money out is non-void expenses by `paid_on`.
  - Arrears are what is still owed on invoices of terms that started BEFORE the selected term.
    Every figure comes from finance.ledger (one allocation, oldest debt first), so a student's
    row here always matches their statement.

Decimal throughout; totals are summed in the database.
"""
import calendar
import re
from bisect import bisect_right
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.db.models import Count, Q, Sum

from school.models import Grade, Term

from .allocation import ZERO
from .ledger import accounts_for, money
from .models import Expense, ExpenseCategory, ExpenseMethod, Payment, PaymentMethod, grade_label

User = get_user_model()

PERIODS = ("day", "week", "month", "term", "year")
MIN_YEAR, MAX_YEAR = 2000, 2100
INCOME_METHODS = tuple(m for m in PaymentMethod if m != PaymentMethod.OPENING_BALANCE)
METHOD_LABELS = dict(PaymentMethod.choices)
EXPENSE_METHOD_LABELS = dict(ExpenseMethod.choices)


class PeriodError(ValueError):
    """A period that cannot be built (bad anchor). Carries the query parameter to blame."""

    def __init__(self, field, message):
        super().__init__(message)
        self.field = field


# ---------------------------------------------------------------------------
# Periods
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Bucket:
    start: date
    end: date
    label: str


@dataclass(frozen=True)
class Period:
    kind: str
    start: date
    end: date
    label: str
    term: Term | None = None

    def buckets(self) -> list:
        """The next unit down, covering start..end with no gap and no overlap."""
        if self.kind in ("day", "week", "month"):
            return [Bucket(d, d, _day_label(d)) for d in _days(self.start, self.end)]
        if self.kind == "term":
            out, start = [], self.start
            while start <= self.end:
                end = min(start + timedelta(days=6 - start.weekday()), self.end)  # to Sunday, clipped
                out.append(Bucket(start, end, f"Week {len(out) + 1}: {_short(start)} to {_short(end)}"))
                start = end + timedelta(days=1)
            return out
        # year: per month
        return [Bucket(date(self.start.year, m, 1), _month_end(self.start.year, m),
                       f"{calendar.month_name[m]} {self.start.year}") for m in range(1, 13)]


def _days(start, end):
    d = start
    while d <= end:
        yield d
        d += timedelta(days=1)


def _month_end(year, month) -> date:
    return date(year, month, calendar.monthrange(year, month)[1])


def _day_label(d: date) -> str:
    return f"{calendar.day_abbr[d.weekday()]} {d.day} {calendar.month_abbr[d.month]}"


def _short(d: date) -> str:
    return f"{d.day} {calendar.month_abbr[d.month]}"


def _long(d: date) -> str:
    return f"{d.day} {calendar.month_name[d.month]} {d.year}"


def _check_year(d: date, field="date"):
    if not MIN_YEAR <= d.year <= MAX_YEAR:
        raise PeriodError(field, f"Pick a date between {MIN_YEAR} and {MAX_YEAR}.")


def period_for(kind: str, anchor: date | None = None, term: Term | None = None, today: date | None = None) -> Period:
    """The period of `kind` containing `anchor` (default today), or `term` for kind="term"."""
    if kind not in PERIODS:
        raise PeriodError("period", f'Unknown period "{kind}". Use one of: {", ".join(PERIODS)}.')
    if kind == "term":
        if term is None:
            raise PeriodError("term", "No term to report on. Add a term first.")
        return Period("term", term.start_date, term.end_date, str(term), term)
    d = anchor or today or date.today()
    _check_year(d)
    if kind == "day":
        return Period("day", d, d, f"{calendar.day_name[d.weekday()]} {_long(d)}")
    if kind == "week":
        start = d - timedelta(days=d.weekday())
        end = start + timedelta(days=6)
        return Period("week", start, end, f"Week of {_long(start)}")
    if kind == "month":
        return Period("month", d.replace(day=1), _month_end(d.year, d.month), f"{calendar.month_name[d.month]} {d.year}")
    return Period("year", date(d.year, 1, 1), date(d.year, 12, 31), str(d.year))


def neighbours(period: Period) -> dict:
    """Query parameters for the previous and next period (None when there is none)."""
    if period.kind == "term":
        terms = list(Term.objects.order_by("start_date", "id"))
        idx = next(i for i, t in enumerate(terms) if t.pk == period.term.pk)
        prev = terms[idx - 1] if idx > 0 else None
        nxt = terms[idx + 1] if idx + 1 < len(terms) else None
        return {"previous": prev and {"term": prev.pk, "label": str(prev)},
                "next": nxt and {"term": nxt.pk, "label": str(nxt)}}
    before = period.start - timedelta(days=1)
    after = period.end + timedelta(days=1)
    return {
        "previous": None if before.year < MIN_YEAR else {"date": period_for(period.kind, before).start},
        "next": None if after.year > MAX_YEAR else {"date": after},
    }


def default_term(today: date) -> Term | None:
    """The current term, else the term running today, else the latest term to have started, else the first."""
    return (Term.objects.filter(is_current=True).first()
            or Term.objects.filter(start_date__lte=today, end_date__gte=today).first()
            or Term.objects.filter(start_date__lte=today).order_by("-start_date", "-id").first()
            or Term.objects.order_by("start_date", "id").first())


# ---------------------------------------------------------------------------
# Cashbook: money in and money out for a period
# ---------------------------------------------------------------------------


def cashbook(period: Period) -> dict:
    span = Q(paid_on__gte=period.start, paid_on__lte=period.end)
    pay = Payment.objects.filter(span)
    exp = Expense.objects.filter(span)
    open_pay = pay.filter(voided_at__isnull=True)
    income_rows = list(open_pay.exclude(method=PaymentMethod.OPENING_BALANCE)
                       .values("paid_on", "method").annotate(total=Sum("amount"), n=Count("id")).order_by())
    expense_rows = list(exp.filter(voided_at__isnull=True).values("paid_on", "category_id", "method")
                        .annotate(total=Sum("amount"), n=Count("id")).order_by())
    opening = open_pay.filter(method=PaymentMethod.OPENING_BALANCE).aggregate(total=Sum("amount"), n=Count("id"))
    voided = {"payments": pay.filter(voided_at__isnull=False).count(),
              "expenses": exp.filter(voided_at__isnull=False).count()}

    buckets = period.buckets()
    starts = [b.start for b in buckets]
    b_in, b_out = defaultdict(lambda: ZERO), defaultdict(lambda: ZERO)
    by_method = {m: [ZERO, 0] for m in INCOME_METHODS}
    by_category, by_out_method = defaultdict(lambda: [ZERO, 0]), {m: [ZERO, 0] for m in ExpenseMethod}
    for r in income_rows:
        b_in[bisect_right(starts, r["paid_on"]) - 1] += r["total"]
        by_method[r["method"]][0] += r["total"]
        by_method[r["method"]][1] += r["n"]
    for r in expense_rows:
        b_out[bisect_right(starts, r["paid_on"]) - 1] += r["total"]
        for acc in (by_category[r["category_id"]], by_out_method[r["method"]]):
            acc[0] += r["total"]
            acc[1] += r["n"]

    income_total = sum((v[0] for v in by_method.values()), ZERO)
    expense_total = sum((v[0] for v in by_category.values()), ZERO)
    names = ExpenseCategory.objects.in_bulk(list(by_category))
    categories = sorted(by_category.items(), key=lambda kv: (-kv[1][0], names[kv[0]].name.lower(), kv[0]))

    data = {
        "period": period.kind,
        "label": period.label,
        "start": period.start,
        "end": period.end,
        "term": None if period.term is None else {"id": period.term.pk, "label": str(period.term)},
        **neighbours(period),
        "money_in": {
            "total": money(income_total),
            "count": sum(v[1] for v in by_method.values()),
            "by_method": [{"method": m.value, "label": METHOD_LABELS[m], "total": money(v[0]), "count": v[1]}
                          for m, v in by_method.items()],
        },
        "money_out": {
            "total": money(expense_total),
            "count": sum(v[1] for v in by_category.values()),
            "by_category": [{"id": cid, "name": names[cid].name, "total": money(v[0]), "count": v[1]}
                            for cid, v in categories],
            "by_method": [{"method": m.value, "label": EXPENSE_METHOD_LABELS[m], "total": money(v[0]), "count": v[1]}
                          for m, v in by_out_method.items()],
        },
        "net": money(income_total - expense_total),
        "opening_balances": {"total": money(opening["total"] or ZERO), "count": opening["n"]},
        "voided": voided,
        "breakdown": [{"start": b.start, "end": b.end, "label": b.label, "money_in": money(b_in[i]),
                       "money_out": money(b_out[i]), "net": money(b_in[i] - b_out[i])}
                      for i, b in enumerate(buckets)],
        "transactions": transactions(period) if period.kind == "day" else None,
    }
    return data


def transactions(period: Period) -> list:
    """Every payment and expense in the period, void ones included and marked (they count in no total)."""
    out = []
    for p in (Payment.objects.filter(paid_on__gte=period.start, paid_on__lte=period.end)
              .select_related("student").order_by("paid_on", "created_at", "id")):
        out.append({"kind": "payment", "id": p.pk, "date": p.paid_on, "number": p.receipt_number,
                    "party": p.student.get_full_name() or p.student.username, "admission_no": p.student.username,
                    "detail": "", "method": p.method, "method_label": METHOD_LABELS.get(p.method, p.method),
                    "reference": p.reference, "money_in": money(p.amount), "money_out": None,
                    "voided": p.is_void, "opening_balance": p.method == PaymentMethod.OPENING_BALANCE,
                    "_at": p.created_at})
    for e in (Expense.objects.filter(paid_on__gte=period.start, paid_on__lte=period.end)
              .select_related("category").order_by("paid_on", "created_at", "id")):
        out.append({"kind": "expense", "id": e.pk, "date": e.paid_on, "number": e.voucher_number,
                    "party": e.payee, "admission_no": "", "detail": e.category.name, "method": e.method,
                    "method_label": EXPENSE_METHOD_LABELS.get(e.method, e.method), "reference": e.reference,
                    "money_in": None, "money_out": money(e.amount), "voided": e.is_void, "opening_balance": False,
                    "_at": e.created_at})
    out.sort(key=lambda t: (t["date"], t["_at"], t["kind"], t["id"]))
    for t in out:
        del t["_at"]
    return out


# ---------------------------------------------------------------------------
# Balances & arrears: every student fee account, as at now, seen from one term
# ---------------------------------------------------------------------------

BALANCE_SORTS = ("balance", "arrears", "name", "class")
# ?status= filters. "clear" = owes nothing (paid up, or in credit).
STATUS_TESTS = {
    "owing": lambda r: r["balance"] > ZERO,
    "arrears": lambda r: r["arrears"] > ZERO,
    "credit": lambda r: r["credit"] > ZERO,
    "clear": lambda r: r["balance"] <= ZERO,
}
SEARCH_BLANKS = re.compile(r"[\s\ufeff]+")
GRADE_ORDER = {g: i for i, (g, _) in enumerate(Grade.choices)}  # PP1, PP2, Grade 1 ... Grade 9


def balances(term: Term, *, grade=None, school_class=None, status="", q="", sort="balance") -> dict:
    """One row per student with any invoice or payment, filtered, sorted, with totals of the rows shown.

    term_*: the selected term's non-void invoices (billed, what the allocation has paid on them,
    what is still outstanding). arrears: outstanding on invoices of terms that started before it.
    later: outstanding on invoices of terms after it (only when looking back at an older term).
    credit: money held that no open invoice needs. balance = arrears + term_outstanding + later
    - credit = billed minus paid over the whole account, the statement's totals.balance.
    """
    students = (User.objects.filter(role="student").filter(Q(invoices__isnull=False) | Q(payments__isnull=False))
                .distinct().select_related("student_profile__school_class"))
    if school_class is not None:
        students = students.filter(student_profile__school_class_id=school_class)
    if grade:
        students = students.filter(student_profile__school_class__grade=grade)
    # Same rule as the screen (frontend lib/reports.ts matchesStudent): the first 5 words, the
    # view having refused anything over 100 characters, so the CSV holds the rows shown. Words
    # split on SEARCH_BLANKS, the union of Python's and JavaScript's whitespace (str.split alone
    # misses U+FEFF, JS \s misses U+0085), so the two sides never disagree (critic round 2).
    for word in [w for w in SEARCH_BLANKS.split(q or "") if w][:5]:
        students = students.filter(Q(username__icontains=word) | Q(first_name__icontains=word)
                                   | Q(last_name__icontains=word))
    students = list(students)
    accounts = accounts_for([s.pk for s in students])

    rows = []
    for s in students:
        acc = accounts[s.pk]
        alloc = acc.allocation
        billed = paid = term_out = arrears = ZERO
        for inv in acc.invoices:
            if inv["voided"]:
                continue
            result = alloc.invoices[inv["id"]]
            if inv["term_id"] == term.pk:
                billed += inv["total"]
                paid += result.paid
                term_out += result.outstanding
            elif inv["term"].start_date < term.start_date:
                arrears += result.outstanding
        outstanding = alloc.outstanding
        row = {
            "billed": billed, "paid": paid, "term_outstanding": term_out, "arrears": arrears,
            "later": outstanding - term_out - arrears, "outstanding": outstanding,
            "credit": alloc.credit, "balance": alloc.balance,
        }
        if status and not STATUS_TESTS[status](row):
            continue
        cls = getattr(getattr(s, "student_profile", None), "school_class", None)
        rows.append({
            "student": {"id": s.pk, "name": s.get_full_name() or s.username, "admission_no": s.username,
                        "is_active": s.is_active},
            "school_class": None if cls is None else {"id": cls.pk, "name": cls.name, "grade": cls.grade,
                                                     "grade_label": grade_label(cls.grade), "year": cls.year},
            **row,
        })

    name_key = lambda r: (r["student"]["name"].lower(), r["student"]["admission_no"])  # noqa: E731
    keys = {
        "balance": lambda r: (-r["balance"], *name_key(r)),
        "arrears": lambda r: (-r["arrears"], -r["balance"], *name_key(r)),
        "name": name_key,
        # School order (PP1 before Grade 1, not alphabetical), then class name; no class last.
        "class": lambda r: (r["school_class"] is None, GRADE_ORDER.get((r["school_class"] or {}).get("grade"), 99),
                            (r["school_class"] or {}).get("name", "").lower(), *name_key(r)),
    }
    rows.sort(key=keys[sort])

    fields = ("billed", "paid", "term_outstanding", "arrears", "later", "outstanding", "credit", "balance")
    totals = {f: sum((r[f] for r in rows), ZERO) for f in fields}
    return {
        "term": {"id": term.pk, "label": str(term), "start_date": term.start_date, "end_date": term.end_date},
        "summary": {
            "students": len(rows),
            "owing": sum(1 for r in rows if r["balance"] > ZERO),
            "with_arrears": sum(1 for r in rows if r["arrears"] > ZERO),
            "in_credit": sum(1 for r in rows if r["credit"] > ZERO),
            **{f: money(v) for f, v in totals.items()},
        },
        "rows": [{**r, **{f: money(r[f]) for f in fields}} for r in rows],
    }
