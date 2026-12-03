"""Finance API (/api/finance/). Bursar: full access. Admin: read-only. Everyone else: 403.

Views only parse input and call the models; the rules (locking, numbering, append-only
invoices, Decimal totals) live in finance/models.py so every route gets them for free.
"""
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Prefetch, ProtectedError, Q
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from django.contrib.auth import get_user_model

from school.models import Grade, Term

from .models import FeeItem, FeeStructure, Invoice, InvoiceLine, StudentFeeOption
from .permissions import FINANCE_PERMISSIONS, FINANCE_ROLES
from .serializers import (
    CopyFeeStructuresSerializer,
    FeeItemSerializer,
    FeeStructureSerializer,
    GenerateInvoicesSerializer,
    InvoiceLineSerializer,
    InvoiceSerializer,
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
        if q := (self.request.query_params.get("q") or "").strip()[:60]:
            qs = qs.filter(Q(username__icontains=q) | Q(first_name__icontains=q) | Q(last_name__icontains=q))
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
