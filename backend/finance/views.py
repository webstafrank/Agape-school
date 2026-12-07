"""Finance API (/api/finance/). Bursar: full access. Admin: read-only. Everyone else: 403.

Views only parse input and call the models; the rules (locking, numbering, append-only
invoices, Decimal totals) live in finance/models.py so every route gets them for free.
"""
import re
from datetime import date

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Count, Prefetch, ProtectedError, Q, Sum, Value
from django.db.models.functions import Coalesce, Lower
from django.shortcuts import get_object_or_404
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from school.models import Grade, Term
from school.permissions import ADMIN, STUDENT, RoleIn, role_of

from .ledger import account_for, accounts_for, fee_rows, statement
from .models import (
    TOTAL_FIELD,
    ZERO,
    DuplicateIdempotencyKey,
    Expense,
    ExpenseCategory,
    ExpenseMethod,
    FeeItem,
    FeeStructure,
    Invoice,
    InvoiceLine,
    Payment,
    PaymentMethod,
    StudentFeeOption,
    normalise_text,
)
from .permissions import FINANCE_PERMISSIONS, FINANCE_ROLES
from .serializers import (
    CopyFeeStructuresSerializer,
    ExpenseCategorySerializer,
    ExpenseCreateSerializer,
    ExpenseSerializer,
    FeeItemSerializer,
    FeeRowSerializer,
    FeeStructureSerializer,
    GenerateInvoicesSerializer,
    InvoiceLineSerializer,
    InvoiceSerializer,
    PaymentCreateSerializer,
    PaymentSerializer,
    ReceiptSerializer,
    StudentFeeOptionSerializer,
    StudentListSerializer,
    VoidSerializer,
)

GRADES = {g for g, _ in Grade.choices}
User = get_user_model()


def as_drf_error(exc: DjangoValidationError) -> ValidationError:
    """Model-level ValidationError -> field-keyed 400 body ("__all__" becomes non_field_errors)."""
    if hasattr(exc, "error_dict"):
        return ValidationError({
            ("non_field_errors" if k == "__all__" else k): v for k, v in exc.message_dict.items()
        })
    return ValidationError({"non_field_errors": exc.messages})


class FinanceView:
    """Shared by every finance view: role allowlist, and model errors become 400s, not 500s."""

    permission_classes = (IsAuthenticated, *FINANCE_PERMISSIONS)
    allowed_roles = FINANCE_ROLES

    def handle_exception(self, exc):
        if isinstance(exc, DjangoValidationError):
            exc = as_drf_error(exc)
        elif isinstance(exc, ProtectedError):
            exc = ValidationError({"non_field_errors": ["This record is in use and cannot be deleted."]})
        return super().handle_exception(exc)

    def int_param(self, name):
        raw = self.request.query_params.get(name)
        if raw in (None, ""):
            return None
        # isdigit() alone accepts "²" (int() then crashes: 500) and "१"/"１" (silently id 1).
        if not (raw.isascii() and raw.isdigit()):
            raise ValidationError({name: f"{name} must be a whole-number id."})
        return int(raw)

    def grade_param(self):
        grade = self.request.query_params.get("grade")
        if grade in (None, ""):
            return None
        if grade not in GRADES:
            raise ValidationError({"grade": f'Unknown grade "{grade}".'})
        return grade


class FeeItemViewSet(FinanceView, viewsets.ModelViewSet):
    serializer_class = FeeItemSerializer
    queryset = FeeItem.objects.all()

    def get_queryset(self):
        qs = super().get_queryset()
        active = self.request.query_params.get("active")
        if active in ("true", "false"):
            qs = qs.filter(is_active=active == "true")
        return qs


class FeeStructureViewSet(FinanceView, viewsets.ModelViewSet):
    """A grade's fee table per term. Locked once that term + grade has a non-void invoice."""

    serializer_class = FeeStructureSerializer

    def get_queryset(self):
        qs = FeeStructure.objects.select_related("term", "fee_item")
        if (term := self.int_param("term")) is not None:
            qs = qs.filter(term_id=term)
        if grade := self.grade_param():
            qs = qs.filter(grade=grade)
        return qs

    @action(detail=False, methods=["post"])
    def copy(self, request):
        s = CopyFeeStructuresSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        report = FeeStructure.objects.copy_between(s.validated_data["from_term"], s.validated_data["to_term"])
        return Response(report, status=status.HTTP_201_CREATED if report["rows_copied"] else status.HTTP_200_OK)


class StudentFeeOptionViewSet(FinanceView, mixins.CreateModelMixin, mixins.ListModelMixin,
                              mixins.RetrieveModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """Per-student opt-ins to optional items. Persist term to term until deleted (opt-out)."""

    serializer_class = StudentFeeOptionSerializer

    def get_queryset(self):
        qs = StudentFeeOption.objects.select_related("student", "fee_item", "created_by")
        if (student := self.int_param("student")) is not None:
            qs = qs.filter(student_id=student)
        if (item := self.int_param("fee_item")) is not None:
            qs = qs.filter(fee_item_id=item)
        if (cls := self.int_param("school_class")) is not None:
            qs = qs.filter(student__student_profile__school_class_id=cls)
        return qs

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class StudentListViewSet(FinanceView, mixins.ListModelMixin, viewsets.GenericViewSet):
    """Who can be billed: active students with their current class. List only, no detail route.

    The bursar cannot read /api/admin/users/; this is the narrow slice finance needs (name,
    admission number, class) to tick opt-ins and pick a student. No guardian, birth date or
    contact fields, so it reveals nothing the invoice list doesn't already.
    """

    serializer_class = StudentListSerializer

    def get_queryset(self):
        qs = (User.objects.filter(role="student", is_active=True)
              .select_related("student_profile__school_class")
              .order_by("first_name", "last_name", "username"))
        if (cls := self.int_param("school_class")) is not None:
            qs = qs.filter(student_profile__school_class_id=cls)
        if grade := self.grade_param():
            qs = qs.filter(student_profile__school_class__grade=grade)
        # Every word must match a name or the admission number, so "Jane Wanjiru" finds Jane
        # Wanjiru (first and last name are separate columns) and word order does not matter.
        # At most 5 words, so a pasted paragraph cannot build a huge query.
        for word in (self.request.query_params.get("q") or "").strip()[:60].split()[:5]:
            qs = qs.filter(Q(username__icontains=word) | Q(first_name__icontains=word)
                           | Q(last_name__icontains=word))
        return qs


class InvoiceViewSet(FinanceView, viewsets.ReadOnlyModelViewSet):
    """Invoices are issued by `generate`, changed only by `lines` (append) and `void`."""

    serializer_class = InvoiceSerializer

    def get_queryset(self):
        qs = Invoice.objects.select_related("student", "term", "school_class", "issued_by", "voided_by").prefetch_related(
            Prefetch("lines", queryset=InvoiceLine.objects.select_related("fee_item", "created_by").order_by("id"))
        )
        for name in ("term", "student", "school_class"):
            if (value := self.int_param(name)) is not None:
                qs = qs.filter(**{f"{name}_id": value})
        if grade := self.grade_param():
            qs = qs.filter(grade=grade)
        voided = self.request.query_params.get("voided")
        if voided not in (None, ""):
            if voided not in ("true", "false"):
                raise ValidationError({"voided": "Use voided=true or voided=false."})
            qs = qs.filter(voided_at__isnull=voided == "false")
        return qs

    def _fresh(self, pk):
        return Response(InvoiceSerializer(self.get_queryset().get(pk=pk)).data)

    @action(detail=False, methods=["post"])
    def generate(self, request):
        s = GenerateInvoicesSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        report = Invoice.objects.generate_for_term(
            s.validated_data["term"], issued_by=request.user, student=s.validated_data.get("student")
        )
        return Response(report, status=status.HTTP_201_CREATED if report["created"] else status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def lines(self, request, pk=None):
        invoice = self.get_object()
        s = InvoiceLineSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        invoice.add_line(created_by=request.user, **s.validated_data)
        res = self._fresh(invoice.pk)
        res.status_code = status.HTTP_201_CREATED
        return res

    @action(detail=True, methods=["post"])
    def void(self, request, pk=None):
        invoice = self.get_object()
        s = VoidSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        invoice.void(by=request.user, reason=s.validated_data["reason"])
        return self._fresh(invoice.pk)


class SetupStatusView(FinanceView, APIView):
    """Counts for the bursar's "set up a term" steps, in a handful of aggregate queries.

    The UI shows where a term stands (items -> fees -> optional items -> invoices) on every
    finance page; fetching every invoice and opt-in to count them client-side does not scale.
    """

    def get(self, request):
        term_id = self.int_param("term")
        if term_id is None:
            raise ValidationError({"term": "term is required."})
        term = Term.objects.filter(pk=term_id).first()
        if term is None:
            raise ValidationError({"term": "No term with that id."})
        order = [g for g, _ in Grade.choices]
        priced = set(FeeStructure.objects.filter(term=term, fee_item__is_optional=False)
                     .values_list("grade", flat=True).distinct())
        locked = FeeStructure.objects.locked_grades(term)
        # Same eligibility as Invoice.objects.generate_for_term: active, in a class of the term's year.
        enrolled = User.objects.filter(role="student", is_active=True,
                                       student_profile__school_class__year=term.year)
        with_students = set(enrolled.values_list("student_profile__school_class__grade", flat=True).distinct())
        to_invoice = (enrolled.filter(student_profile__school_class__grade__in=priced)
                      .exclude(invoices__term=term, invoices__voided_at__isnull=True).count())
        return Response({
            "term": term.pk,
            "active_items": FeeItem.objects.filter(is_active=True).count(),
            "active_optional_items": FeeItem.objects.filter(is_active=True, is_optional=True).count(),
            "grades_priced": [g for g in order if g in priced],
            "grades_locked": [g for g in order if g in locked],
            # Grades with active students in a class of this term's year: the ones that need fees.
            "grades_with_students": [g for g in order if g in with_students],
            # Students a "generate" run would bill right now (priced grade, no open invoice).
            "students_to_invoice": to_invoice,
            "opt_ins": StudentFeeOption.objects.filter(student__is_active=True).count(),
            "open_invoices": Invoice.objects.filter(term=term, voided_at__isnull=True).count(),
        })


# ---------------------------------------------------------------------------
# Payments and statements (bursar writes, admin reads)
# ---------------------------------------------------------------------------

IDEMPOTENCY_HEADER = "Idempotency-Key"
ISO_DATE = re.compile(r"\d{4}-\d{2}-\d{2}", re.ASCII)


def date_param(request, name):
    raw = request.query_params.get(name)
    if raw in (None, ""):
        return None
    try:
        # Strictly YYYY-MM-DD: fromisoformat alone also takes week dates such as "2027-W01-1"
        # (critic round 2 on the reports).
        return date.fromisoformat(raw) if ISO_DATE.fullmatch(raw) else _bad_date(name)
    except ValueError:
        return _bad_date(name)


def _bad_date(name):
    raise ValidationError({name: f"{name} must be a date like 2027-01-31."})


def idempotency_key(request) -> str:
    """The request's Idempotency-Key header ("" when absent). Payments and expenses share it."""
    key = (request.headers.get(IDEMPOTENCY_HEADER) or "").strip()
    if len(key) > 64 or not (key.isascii() and key.isprintable()):
        raise ValidationError({"idempotency_key": [f"{IDEMPOTENCY_HEADER} must be at most 64 printable characters."]})
    return key


class WithAllocation:
    """List/retrieve payments with what each paid off: the accounts of every student on the
    page are loaded in one batch (finance.ledger.accounts_for), never one per row."""

    def _render(self, payments, many=False, status_code=status.HTTP_200_OK):
        rows = list(payments) if many else [payments]
        accounts = accounts_for({p.student_id for p in rows})
        data = self.get_serializer(payments, many=many, context={**self.get_serializer_context(),
                                                                  "accounts": accounts}).data
        return Response(data, status=status_code)

    def list(self, request, *args, **kwargs):
        return self._render(self.get_queryset(), many=True)

    def retrieve(self, request, *args, **kwargs):
        return self._render(self.get_object())


class PaymentViewSet(FinanceView, WithAllocation, mixins.CreateModelMixin, viewsets.GenericViewSet):
    """Record payments (each gets a receipt number), list and read them, void them. No edit, no delete.

    POST honours an `Idempotency-Key` header: a repeat with the same key (a double click, a
    retried request) returns the receipt already issued (200) instead of a second one.
    """

    serializer_class = PaymentSerializer

    def get_queryset(self):
        qs = Payment.objects.select_related("student", "received_by", "voided_by")
        if (student := self.int_param("student")) is not None:
            qs = qs.filter(student_id=student)
        method = self.request.query_params.get("method")
        if method not in (None, ""):
            if method not in PaymentMethod.values:
                raise ValidationError({"method": f'Unknown method "{method}".'})
            qs = qs.filter(method=method)
        voided = self.request.query_params.get("voided")
        if voided not in (None, ""):
            if voided not in ("true", "false"):
                raise ValidationError({"voided": "Use voided=true or voided=false."})
            qs = qs.filter(voided_at__isnull=voided == "false")
        date_from, date_to = date_param(self.request, "date_from"), date_param(self.request, "date_to")
        if date_from and date_to and date_from > date_to:
            raise ValidationError({"date_to": "date_to must be on or after date_from."})
        if date_from:
            qs = qs.filter(paid_on__gte=date_from)
        if date_to:
            qs = qs.filter(paid_on__lte=date_to)
        return qs

    def _fresh(self, pk, status_code=status.HTTP_200_OK):
        return self._render(Payment.objects.select_related("student", "received_by", "voided_by").get(pk=pk),
                            status_code=status_code)

    def create(self, request, *args, **kwargs):
        key = idempotency_key(request)
        s = PaymentCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        payment = Payment(received_by=request.user, idempotency_key=key, **s.validated_data)
        if key and (existing := Payment.objects.filter(idempotency_key=key).first()) is not None:
            return self._replay(existing, payment)
        try:
            payment.save()
        except DuplicateIdempotencyKey as dup:  # the same key raced us and won
            return self._replay(dup.existing, payment)
        return self._fresh(payment.pk, status.HTTP_201_CREATED)

    REPLAY_FIELDS = ("student_id", "amount", "method", "reference", "paid_on", "note", "transaction_total")

    def _replay(self, existing, attempt):
        """A repeat of an Idempotency-Key. Same request: the receipt already issued (200).

        Every client-supplied field is compared in stored form (paid_on as sent, or today when
        omitted, as on the first request): any difference is a 400, never a silently dropped
        change. If that receipt has since been voided, 409: replaying must not hand back a void
        receipt as if the payment were recorded; a new key records it again.
        """
        attempt.normalise()
        changed = [f.removesuffix("_id") for f in self.REPLAY_FIELDS
                   if getattr(existing, f) != getattr(attempt, f)]
        if changed:
            raise ValidationError({"idempotency_key": [(
                f"This {IDEMPOTENCY_HEADER} was already used for receipt {existing.receipt_number} with a different "
                f"{', '.join(changed)}. Send a new key for a new payment.")]})
        if existing.is_void:
            return Response({"idempotency_key": [(
                f"This {IDEMPOTENCY_HEADER} recorded receipt {existing.receipt_number}, which has since been voided. "
                "To record the payment again, send it with a new key.")], "receipt_number": existing.receipt_number},
                status=status.HTTP_409_CONFLICT)
        return self._fresh(existing.pk)

    @action(detail=True, methods=["post"])
    def void(self, request, pk=None):
        payment = self.get_object()
        s = VoidSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        payment.void(by=request.user, reason=s.validated_data["reason"])
        return self._fresh(payment.pk)


# ---------------------------------------------------------------------------
# Expenses and expense categories (bursar writes, admin reads, nobody else)
# ---------------------------------------------------------------------------


def bool_param(request, name):
    raw = request.query_params.get(name)
    if raw in (None, ""):
        return None
    if raw not in ("true", "false"):
        raise ValidationError({name: f"Use {name}=true or {name}=false."})
    return raw == "true"


PAYEE_FILTER_MAX = 100


class ExpenseCategoryViewSet(FinanceView, viewsets.ModelViewSet):
    """The bursar adds, renames, deactivates and reactivates categories; deletes only unused ones.

    The list shows active categories unless `?include_inactive=true`. Detail routes reach every
    category, active or not, so an inactive one can be read, renamed and reactivated.
    """

    serializer_class = ExpenseCategorySerializer

    def get_queryset(self):
        # Explicit order: Meta.ordering is dropped from GROUP BY (annotated) queries.
        qs = ExpenseCategory.objects.annotate(expense_count=Count("expenses")).order_by(Lower("name"), "id")
        if self.action == "list" and not bool_param(self.request, "include_inactive"):
            qs = qs.filter(is_active=True)
        return qs

    def perform_destroy(self, instance):
        instance.delete()  # ExpenseCategory.delete refuses a used category with a clear 400


class ExpenseViewSet(FinanceView, mixins.CreateModelMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                     viewsets.GenericViewSet):
    """Record expenses (each gets a PV voucher number), list and read them, void them. No edit, no delete.

    POST honours an `Idempotency-Key` header exactly as payments do. `summary/` gives totals for
    the same filters, incl. how many open expenses still lack a receipt photo.
    """

    serializer_class = ExpenseSerializer
    @staticmethod
    def base():
        return Expense.objects.select_related("category", "recorded_by", "voided_by")

    def get_queryset(self):
        qs = self.base()
        if (category := self.int_param("category")) is not None:
            qs = qs.filter(category_id=category)
        method = self.request.query_params.get("method")
        if method not in (None, ""):
            if method not in ExpenseMethod.values:
                raise ValidationError({"method": f'Unknown method "{method}". Use one of: '
                                                 f'{", ".join(ExpenseMethod.values)}.'})
            qs = qs.filter(method=method)
        if (voided := bool_param(self.request, "voided")) is not None:
            qs = qs.filter(voided_at__isnull=not voided)
        if (has_receipt := bool_param(self.request, "has_receipt")) is not None:
            qs = qs.exclude(receipt_url="") if has_receipt else qs.filter(receipt_url="")
        date_from, date_to = date_param(self.request, "date_from"), date_param(self.request, "date_to")
        if date_from and date_to and date_from > date_to:
            raise ValidationError({"date_to": "date_to must be on or after date_from."})
        if date_from:
            qs = qs.filter(paid_on__gte=date_from)
        if date_to:
            qs = qs.filter(paid_on__lte=date_to)
        payee = self.request.query_params.get("payee")
        if payee not in (None, ""):
            # Tidied like stored payees (normalise_text), so a pasted search term matches too.
            # Refuse an over-long raw term before tidying: cutting it first could leave only
            # blanks, tidy to "" and silently drop the filter (critic round 2, L1).
            if len(payee) > 4 * PAYEE_FILTER_MAX:
                raise ValidationError({"payee": f"Search with at most {PAYEE_FILTER_MAX} characters."})
            payee = normalise_text(payee)
            if len(payee) > PAYEE_FILTER_MAX:
                raise ValidationError({"payee": f"Search with at most {PAYEE_FILTER_MAX} characters."})
            if payee:
                qs = qs.filter(payee__icontains=payee)
        return qs

    @action(detail=False, methods=["get"])
    def summary(self, request):
        """Counts and Decimal totals for the filtered expenses, in one aggregate query.

        `missing_receipt_count` / `missing_receipt_total`: open (non-void) expenses with no
        receipt photo, so the bursar can chase them. Void expenses never count towards totals.
        """
        is_open = Q(voided_at__isnull=True)
        missing = is_open & Q(receipt_url="")
        def money(cond):
            return Coalesce(Sum("amount", filter=cond), Value(ZERO), output_field=TOTAL_FIELD)

        totals = self.get_queryset().order_by().aggregate(
            count=Count("id"),
            open_count=Count("id", filter=is_open),
            open_total=money(is_open),
            voided_count=Count("id", filter=~is_open),
            missing_receipt_count=Count("id", filter=missing),
            missing_receipt_total=money(missing),
        )
        for key in ("open_total", "missing_receipt_total"):
            totals[key] = f"{totals[key]:.2f}"
        return Response(totals)

    def _fresh(self, pk, status_code=status.HTTP_200_OK):
        return Response(ExpenseSerializer(self.base().get(pk=pk)).data, status=status_code)

    def create(self, request, *args, **kwargs):
        key = idempotency_key(request)
        s = ExpenseCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        expense = Expense(recorded_by=request.user, idempotency_key=key, **s.validated_data)
        if key and (existing := Expense.objects.filter(idempotency_key=key).first()) is not None:
            return self._replay(existing, expense)
        try:
            expense.save()
        except DuplicateIdempotencyKey as dup:  # the same key raced us and won
            return self._replay(dup.existing, expense)
        return self._fresh(expense.pk, status.HTTP_201_CREATED)

    REPLAY_FIELDS = ("category_id", "amount", "method", "reference", "paid_on", "payee", "description", "receipt_url")

    def _replay(self, existing, attempt):
        """A repeat of an Idempotency-Key: same semantics as PaymentViewSet._replay.

        Same request (every client field compared in stored form): the voucher already issued
        (200). Any field different: 400 naming the fields. That voucher voided since: 409.
        """
        attempt.normalise()
        changed = [f.removesuffix("_id") for f in self.REPLAY_FIELDS
                   if getattr(existing, f) != getattr(attempt, f)]
        if changed:
            raise ValidationError({"idempotency_key": [(
                f"This {IDEMPOTENCY_HEADER} was already used for voucher {existing.voucher_number} with a different "
                f"{', '.join(changed)}. Send a new key for a new expense.")]})
        if existing.is_void:
            return Response({"idempotency_key": [(
                f"This {IDEMPOTENCY_HEADER} recorded voucher {existing.voucher_number}, which has since been voided. "
                "To record the expense again, send it with a new key.")], "voucher_number": existing.voucher_number},
                status=status.HTTP_409_CONFLICT)
        return self._fresh(existing.pk)

    @action(detail=True, methods=["post"])
    def void(self, request, pk=None):
        expense = self.get_object()
        s = VoidSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        expense.void(by=request.user, reason=s.validated_data["reason"])
        return self._fresh(expense.pk)


class StudentStatementView(FinanceView, APIView):
    """GET /api/finance/students/<id>/statement/: any student's statement, active or not."""

    def get(self, request, pk):
        student = get_object_or_404(
            User.objects.filter(role="student").select_related("student_profile__school_class"), pk=pk)
        return Response(statement(student))


# ---------------------------------------------------------------------------
# The signed-in student's own statement and receipts (students only)
# ---------------------------------------------------------------------------


class StudentOnlyView:
    """Students only, and only their own rows: every queryset filters by request.user, so
    another student's id is simply not found (404), never forbidden (403) or shown."""

    permission_classes = (IsAuthenticated, RoleIn)
    allowed_roles = (STUDENT,)


class MyStatementView(StudentOnlyView, APIView):
    def get(self, request):
        student = User.objects.select_related("student_profile__school_class").get(pk=request.user.pk)
        return Response(statement(student, for_student=True))


class MyReceiptViewSet(StudentOnlyView, WithAllocation, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                       viewsets.GenericViewSet):
    """The signed-in student's receipts. Void receipts are not receipts any more: never listed."""

    serializer_class = ReceiptSerializer

    def get_queryset(self):
        return Payment.objects.open().filter(student=self.request.user).select_related("student", "received_by")


class SchoolFeesViewSet(viewsets.ViewSet):
    """GET /api/school/fees/: the student portal's Fees page, now served from finance.

    Same response shape as the old FeeRecordViewSet (id, student, term, term_label,
    amount_due, amount_paid, balance, updated_at), one row per term with a non-void invoice;
    `id` is that invoice's id. Students see their own rows; the admin sees everyone's
    (read-only); staff and the bursar get 403, as before.
    """

    permission_classes = (IsAuthenticated, RoleIn)
    allowed_roles = (STUDENT, ADMIN)

    def _student_ids(self, request):
        if role_of(request.user) == STUDENT:
            return [request.user.pk]
        return Invoice.objects.order_by().values_list("student_id", flat=True).distinct()

    def list(self, request):
        accounts = accounts_for(self._student_ids(request))
        rows = [row for sid in sorted(accounts) for row in fee_rows(accounts[sid])]
        return Response(FeeRowSerializer(rows, many=True).data)

    def retrieve(self, request, pk=None):
        if not (pk.isascii() and pk.isdigit()):
            raise NotFound()
        owner = Invoice.objects.open().filter(pk=int(pk))
        if role_of(request.user) == STUDENT:
            owner = owner.filter(student=request.user)
        student_id = owner.values_list("student_id", flat=True).first()
        if student_id is None:
            raise NotFound()
        row = next(r for r in fee_rows(account_for(student_id)) if r["id"] == int(pk))
        return Response(FeeRowSerializer(row).data)
