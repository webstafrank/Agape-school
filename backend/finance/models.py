"""School fees: fee items, per-grade fee tables, opt-ins, invoices.

Design: docs/finance.md, with the owner decisions of 2026-12-02 that override it:
  (a) fees are set PER GRADE per term, so every stream of a grade pays the same;
  (b) optional items (lunch, transport, clubs) are a per-student opt-in that stays
      until removed; invoice generation bills them automatically;
  (c) a grade's fee table for a term is LOCKED once any non-void invoice exists for
      that term + grade. Corrections go on individual invoices as adjustment lines.
      Voiding every invoice for that term + grade unlocks it.

Every rule lives here, on the models and their managers, so anything that goes through
the models (API, Django admin, shell, a later report job) gets the same checks. Only raw
SQL or Django's base QuerySet can go around them; the database constraints (unique open
invoice per student+term, positive amounts) still hold there.
  - `DocumentSequence.next_number` hands out gapless numbers inside the caller's
    transaction; a rollback gives the number back. `Invoice.save` is its only caller for
    invoices and refuses a hand-picked number; invoices can't be bulk-created.
  - `FeeStructure.save/delete` and its queryset's `update/delete/bulk_create` refuse to
    touch a locked (term, grade). `FeeStructure.objects.copy_between` copies a term's table.
  - `Invoice.objects.generate_for_term` issues invoices; `Invoice.add_line` and
    `Invoice.void` are the only ways an invoice changes after it is issued. Invoice and
    line rows refuse edits and deletes at the model and queryset level, and
    `InvoiceLine.save` refuses lines on void invoices and any discount that would take
    the total below zero (under a lock on the invoice row).
  - `Payment.save` numbers receipts (RCT-<year of paid_on>-NNNNN) the same gapless way,
    normalises and de-duplicates references, and refuses edits; `Payment.void` is the only
    change after posting. Opening balances are never created here: only the FeeRecord data
    migration (finance/fee_records.py, historical models) writes them.
  - `Expense.save` numbers payment vouchers (PV-<year of paid_on>-NNNNN) the same way and
    refuses edits; `Expense.void` is the only change after posting. `ExpenseCategory` rows
    are renamed and (de)activated freely but deleted only while no expense uses them.

Money is Decimal end to end. An invoice total is derived from its lines, never stored, and
what a payment paid off is derived by finance/allocation.py, never stored either.
"""
import unicodedata
from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import IntegrityError, models, transaction
from django.db.models import Case, DecimalField, F, Q, Sum, Value, When
from django.db.models.functions import Coalesce, Lower
from django.utils import timezone

from core.validators import validate_image_host
from school.models import Grade, SchoolClass, Term

User = settings.AUTH_USER_MODEL
STUDENT = "student"
CENTS = Decimal("0.01")
ZERO = Decimal("0.00")
MONEY = {"max_digits": 12, "decimal_places": 2}
TOTAL_FIELD = DecimalField(max_digits=14, decimal_places=2)


def grade_label(grade: str) -> str:
    return dict(Grade.choices).get(grade, grade)


def _lock_term(term_id) -> None:
    """Serialise fee-table writes and invoice issuing for one term.

    Both take this row lock first, so a fee row cannot change while invoices for the same
    term are being generated (PostgreSQL; select_for_update is a no-op on sqlite).
    """
    list(Term.objects.select_for_update().filter(pk=term_id).values_list("pk", flat=True))


class ImmutableRowError(ValidationError):
    """Raised when code tries to edit or delete a posted invoice or invoice line."""


# ---------------------------------------------------------------------------
# Document numbers
# ---------------------------------------------------------------------------


class DocumentSequence(models.Model):
    """The last number used per (prefix, year): INV-2027-00042, RCT-2027-00007, ..."""

    prefix = models.CharField(max_length=10)
    year = models.PositiveSmallIntegerField()
    last_value = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ("prefix", "year")
        constraints = [models.UniqueConstraint(fields=("prefix", "year"), name="unique_sequence_per_prefix_year")]

    def __str__(self) -> str:
        return f"{self.prefix}-{self.year}: {self.last_value}"

    @staticmethod
    def format(prefix: str, year: int, value: int) -> str:
        return f"{prefix}-{year}-{value:05d}"

    @classmethod
    def next_number(cls, prefix: str, year: int) -> str:
        """Allocate the next number for (prefix, year), e.g. "INV-2027-00042".

        Must run inside the CALLER'S transaction (the one that inserts the numbered
        document): the row stays locked until that transaction ends, and if it rolls back
        the increment rolls back with it, so a number is never burnt. Numbering restarts
        at 00001 for each new year.
        """
        if not transaction.get_connection().in_atomic_block:
            raise RuntimeError(
                "DocumentSequence.next_number must run inside the transaction that saves the "
                "numbered document, or a failed save would leave a gap."
            )
        # get_or_create on a select_for_update queryset locks an existing row; a row it
        # creates is ours until commit. A concurrent first insert loses on the unique
        # constraint (inside get_or_create's savepoint) and then reads the row FOR UPDATE.
        seq, _ = cls.objects.select_for_update().get_or_create(prefix=prefix, year=year)
        cls.objects.filter(pk=seq.pk).update(last_value=F("last_value") + 1)
        seq.refresh_from_db(fields=["last_value"])
        return cls.format(prefix, year, seq.last_value)


# ---------------------------------------------------------------------------
# Fee items, fee tables, opt-ins
# ---------------------------------------------------------------------------


class FeeItem(models.Model):
    """Something the school charges for: Tuition, Lunch, Transport, Swimming club, ..."""

    name = models.CharField(max_length=80)
    description = models.CharField(max_length=300, blank=True)
    is_optional = models.BooleanField(
        default=False, help_text="Optional items are billed only to students who opted in (lunch, transport, clubs)."
    )
    is_active = models.BooleanField(
        default=True, help_text="Inactive items cannot be added to new fee tables or opt-ins."
    )
    sort_order = models.PositiveSmallIntegerField(default=0, help_text="Lower numbers come first on invoices.")

    class Meta:
        ordering = ("sort_order", "name")
        constraints = [models.UniqueConstraint(Lower("name"), name="unique_fee_item_name_ci")]

    def __str__(self) -> str:
        return self.name

    def is_used(self) -> bool:
        return (
            self.structures.exists() or self.opt_ins.exists() or self.invoice_lines.exists()
        ) if self.pk else False

    def clean(self):
        self.name = (self.name or "").strip()
        if not self.name:
            raise ValidationError({"name": "Give the fee item a name."})
        if FeeItem.objects.filter(name__iexact=self.name).exclude(pk=self.pk).exists():
            raise ValidationError({"name": f'A fee item called "{self.name}" already exists.'})
        if self.pk:
            before = FeeItem.objects.filter(pk=self.pk).values_list("is_optional", flat=True).first()
            if before is not None and before != self.is_optional and self.is_used():
                raise ValidationError({"is_optional": (
                    "This item is already on fee tables, opt-ins or invoices, so it cannot switch between "
                    "optional and compulsory. Create a new item instead."
                )})

    def save(self, *args, **kwargs):
        with transaction.atomic():
            # clean() checks the case-insensitive name with a field-keyed message; the
            # Lower(name) constraint stays as the database backstop.
            self.full_clean(validate_constraints=False)
            super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        if self.is_used():
            raise ValidationError({"name": (
                f'"{self.name}" is already used on fee tables, opt-ins or invoices, so it cannot be deleted. '
                "Mark it inactive instead."
            )})
        return super().delete(*args, **kwargs)


class FeeStructureQuerySet(models.QuerySet):
    """Fee-table rows. Bulk writes check the lock too, so nothing slips past it."""

    @staticmethod
    def _locking_invoices():
        """Invoices priced from a fee table. Invoices migrated from FeeRecords were not (their
        amount is the old FeeRecord's), and their grade may be a guess for past terms, so they
        never lock a fee table (critic round 1, defect 5)."""
        return Invoice.objects.filter(voided_at__isnull=True, migrated_from__isnull=True)

    def locked_for(self, term, grade) -> bool:
        """True when (term, grade) has a non-void, fee-table-priced invoice, which freezes its fee table."""
        return self._locking_invoices().filter(term=term, grade=grade).exists()

    def locked_grades(self, term) -> set[str]:
        return set(self._locking_invoices().filter(term=term).values_list("grade", flat=True).distinct())

    def _assert_unlocked(self, pairs) -> None:
        for term_id in sorted({t for t, _ in pairs}):
            _lock_term(term_id)
        for term_id, grade in sorted(set(pairs)):
            if self.locked_for(term_id, grade):
                raise ValidationError({"grade": FeeStructure.locked_message(term_id, grade)})

    def update(self, **kwargs):
        with transaction.atomic(using=self.db):
            pairs = set(self.values_list("term_id", "grade"))
            new_term = kwargs.get("term_id", getattr(kwargs.get("term"), "pk", kwargs.get("term")))
            new_grade = kwargs.get("grade")
            if new_term is not None or new_grade is not None:
                pairs |= {(new_term or t, new_grade or g) for t, g in pairs}
            self._assert_unlocked(pairs)
            return super().update(**kwargs)

    update.queryset_only = True

    def delete(self):
        with transaction.atomic(using=self.db):
            self._assert_unlocked(set(self.values_list("term_id", "grade")))
            return super().delete()

    delete.queryset_only = True

    def bulk_create(self, objs, *args, **kwargs):
        objs = list(objs)
        with transaction.atomic(using=self.db):
            self._assert_unlocked({(o.term_id, o.grade) for o in objs})
            for o in objs:
                o.full_clean(validate_unique=False, validate_constraints=False)
            return super().bulk_create(objs, *args, **kwargs)

    def copy_between(self, from_term, to_term) -> dict:
        """Copy from_term's fee table into to_term, grade by grade.

        Only grades with NO rows in to_term receive rows, so nothing is ever overwritten.
        Locked grades are never touched. Inactive items are not copied. Returns a report.
        """
        if from_term.pk == to_term.pk:
            raise ValidationError({"to_term": "Choose a different term to copy into."})
        with transaction.atomic(using=self.db):
            _lock_term(to_term.pk)
            source = defaultdict(list)
            for row in self.filter(term=from_term).select_related("fee_item"):
                source[row.grade].append(row)
            if not source:
                # Copying nothing would answer 200 and look like it worked.
                raise ValidationError({"from_term": f"{from_term} has no fees set, so there is nothing to copy."})
            existing = set(self.filter(term=to_term).values_list("grade", flat=True).distinct())
            locked = self.locked_grades(to_term)
            report = {
                "from_term": from_term.pk, "to_term": to_term.pk,
                "copied": {}, "skipped": {}, "skipped_inactive_items": {}, "rows_copied": 0,
            }
            for grade in [g for g, _ in Grade.choices if g in source]:
                if grade in locked:
                    report["skipped"][grade] = "locked"
                    continue
                if grade in existing:
                    report["skipped"][grade] = "already_has_fees"
                    continue
                active = [r for r in source[grade] if r.fee_item.is_active]
                inactive = [r.fee_item.name for r in source[grade] if not r.fee_item.is_active]
                if inactive:
                    report["skipped_inactive_items"][grade] = inactive
                for row in active:
                    FeeStructure(term=to_term, grade=grade, fee_item=row.fee_item, amount=row.amount).save()
                if active:
                    report["copied"][grade] = len(active)
                    report["rows_copied"] += len(active)
            return report


class FeeStructure(models.Model):
    """One line of a grade's fee table for a term: e.g. Term 1 2027, Grade 4, Tuition, 18,500.00."""

    term = models.ForeignKey(Term, on_delete=models.PROTECT, related_name="fee_structures")
    grade = models.CharField(max_length=10, choices=Grade.choices)
    fee_item = models.ForeignKey(FeeItem, on_delete=models.PROTECT, related_name="structures")
    amount = models.DecimalField(**MONEY, validators=[MinValueValidator(CENTS)])

    objects = FeeStructureQuerySet.as_manager()

    class Meta:
        ordering = ("term", "grade", "fee_item__sort_order", "fee_item__name")
        constraints = [
            models.UniqueConstraint(fields=("term", "grade", "fee_item"), name="unique_fee_per_term_grade_item"),
            models.CheckConstraint(condition=Q(amount__gt=0), name="fee_structure_amount_positive"),
        ]

    def __str__(self) -> str:
        return f"{self.term} {grade_label(self.grade)}: {self.fee_item} {self.amount}"

    @staticmethod
    def locked_message(term_id, grade) -> str:
        term = Term.objects.filter(pk=term_id).first()
        return (
            f"The {grade_label(grade)} fee table for {term or 'this term'} is locked because invoices have "
            "been issued. Add an adjustment line to the invoices that need correcting, or void every "
            f"{grade_label(grade)} invoice for that term to unlock it."
        )

    def _pairs(self) -> set:
        pairs = {(self.term_id, self.grade)}
        if self.pk:
            before = FeeStructure.objects.filter(pk=self.pk).values_list("term_id", "grade").first()
            if before:
                pairs.add(before)
        return pairs

    def clean(self):
        if self.term_id and self.grade:
            for term_id, grade in self._pairs():
                if FeeStructure.objects.locked_for(term_id, grade):
                    raise ValidationError({"grade": self.locked_message(term_id, grade)})
        if self.fee_item_id:
            before = FeeStructure.objects.filter(pk=self.pk).values_list("fee_item_id", flat=True).first()
            if before != self.fee_item_id and not self.fee_item.is_active:
                raise ValidationError({"fee_item": f'"{self.fee_item}" is inactive. Reactivate it first.'})

    def save(self, *args, **kwargs):
        with transaction.atomic():
            for term_id in sorted({t for t, _ in self._pairs() if t}):
                _lock_term(term_id)
            self.full_clean()
            super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        with transaction.atomic():
            FeeStructure.objects.filter(pk=self.pk)._assert_unlocked(self._pairs())
            return super().delete(*args, **kwargs)


class StudentFeeOption(models.Model):
    """A student's opt-in to an optional item. Stays in place term after term until removed."""

    student = models.ForeignKey(User, on_delete=models.CASCADE, related_name="fee_options",
                                limit_choices_to={"role": STUDENT})
    fee_item = models.ForeignKey(FeeItem, on_delete=models.PROTECT, related_name="opt_ins",
                                 limit_choices_to={"is_optional": True})
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ("student__username", "fee_item__sort_order", "fee_item__name")
        constraints = [models.UniqueConstraint(fields=("student", "fee_item"), name="unique_opt_in_per_student_item")]

    def __str__(self) -> str:
        return f"{self.student} opts in to {self.fee_item}"

    def clean(self):
        if self.student_id and self.student.role != STUDENT:
            raise ValidationError({"student": "Only students can opt in to fee items."})
        if self.fee_item_id:
            if not self.fee_item.is_optional:
                raise ValidationError({"fee_item": f'"{self.fee_item}" is compulsory; every student pays it already.'})
            if not self.pk and not self.fee_item.is_active:
                raise ValidationError({"fee_item": f'"{self.fee_item}" is inactive. Reactivate it first.'})

    def save(self, *args, **kwargs):
        if self.pk:
            raise ImmutableRowError("Opt-ins are not edited. Remove this one and add a new one.")
        with transaction.atomic():
            self.full_clean()
            super().save(*args, **kwargs)


# ---------------------------------------------------------------------------
# Invoices
# ---------------------------------------------------------------------------


class AppendOnlyQuerySet(models.QuerySet):
    """Posted finance rows are never bulk-edited or deleted."""

    def update(self, **kwargs):
        raise ImmutableRowError("Posted finance records cannot be edited. Void the invoice or add an adjustment line.")

    update.queryset_only = True

    def delete(self):
        raise ImmutableRowError("Posted finance records cannot be deleted. Void the invoice instead.")

    delete.queryset_only = True


class SkipReason:
    INACTIVE = "inactive"
    NO_CLASS = "no_class"
    CLASS_NOT_IN_TERM_YEAR = "class_not_in_term_year"
    NO_FEE_TABLE = "no_fee_table"
    NO_COMPULSORY_FEES = "no_compulsory_fees"
    ALL = (INACTIVE, NO_CLASS, CLASS_NOT_IN_TERM_YEAR, NO_FEE_TABLE, NO_COMPULSORY_FEES)
    LABELS = {
        INACTIVE: "Account is deactivated",
        NO_CLASS: "Not in a class",
        CLASS_NOT_IN_TERM_YEAR: "Class is not in this term's year",
        NO_FEE_TABLE: "No fee table for this grade and term",
        NO_COMPULSORY_FEES: "Fee table has no compulsory items",
    }


_GRADE_ORDER = {value: i for i, value in enumerate(Grade.values)}


def _billing_order(student):
    """Invoice numbers run grade by grade in school order (PP1, PP2, Grade 1...; as text,
    "grade-*" would sort before "pp*"), then class name, then admission number.
    Students without a class sort last."""
    profile = getattr(student, "student_profile", None)
    cls = profile.school_class if profile else None
    if cls is None:
        return (len(_GRADE_ORDER), "", student.username)
    return (_GRADE_ORDER.get(cls.grade, len(_GRADE_ORDER)), cls.name, student.username)


class InvoiceQuerySet(AppendOnlyQuerySet):
    def bulk_create(self, objs, *args, **kwargs):
        # bulk_create skips save(), so it would skip numbering, the term lock and validation.
        raise ImmutableRowError("Invoices are issued one at a time by generate_for_term.")

    bulk_create.queryset_only = True

    def open(self):
        return self.filter(voided_at__isnull=True)

    def with_totals(self):
        """Annotate `computed_total` (Decimal) with charges minus discounts, in the database."""
        signed = Case(
            When(lines__kind=InvoiceLine.Kind.DISCOUNT, then=-F("lines__amount")),
            default=F("lines__amount"),
            output_field=TOTAL_FIELD,
        )
        return self.annotate(computed_total=Coalesce(Sum(signed), Value(ZERO), output_field=TOTAL_FIELD))

    def generate_for_term(self, term, issued_by, student=None) -> dict:
        """Issue one invoice per eligible student for `term`. Atomic and idempotent.

        Eligible: an active student whose class is in the term's year, whose grade has a fee
        table for the term with at least one compulsory row, and who has no non-void invoice
        for the term yet. Lines: every compulsory row of the grade, then every optional row
        the student opted in to. Everyone else is counted in the report, by reason and grade.
        """
        UserModel = get_user_model()
        with transaction.atomic(using=self.db):
            _lock_term(term.pk)
            table = defaultdict(lambda: {"compulsory": [], "optional": {}})
            for row in FeeStructure.objects.filter(term=term).select_related("fee_item"):
                if row.fee_item.is_optional:
                    table[row.grade]["optional"][row.fee_item_id] = row
                else:
                    table[row.grade]["compulsory"].append(row)
            invoiced = set(self.filter(term=term, voided_at__isnull=True).values_list("student_id", flat=True))
            opt_ins = defaultdict(set)
            for sid, item_id in StudentFeeOption.objects.values_list("student_id", "fee_item_id"):
                opt_ins[sid].add(item_id)

            students = UserModel.objects.filter(role=STUDENT).select_related("student_profile__school_class")
            if student is not None:
                students = students.filter(pk=student.pk)

            created, created_by_grade = [], Counter()
            skipped, skipped_by_grade, skipped_students = Counter(), defaultdict(Counter), []
            already, opt_ins_not_priced = 0, 0
            for s in sorted(students, key=_billing_order):
                profile = getattr(s, "student_profile", None)
                cls = profile.school_class if profile else None
                grade = cls.grade if cls else None
                reason = None
                # An open invoice is final whatever has happened to the student since it was
                # issued (deactivated, moved class, left the year): count it, never "skip" it.
                if s.pk in invoiced:
                    already += 1
                    continue
                if not s.is_active:
                    reason = SkipReason.INACTIVE
                elif cls is None:
                    reason = SkipReason.NO_CLASS
                elif cls.year != term.year:
                    reason = SkipReason.CLASS_NOT_IN_TERM_YEAR
                elif grade not in table:
                    reason = SkipReason.NO_FEE_TABLE
                elif not table[grade]["compulsory"]:
                    reason = SkipReason.NO_COMPULSORY_FEES
                if reason:
                    skipped[reason] += 1
                    skipped_by_grade[grade or "unassigned"][reason] += 1
                    skipped_students.append({"id": s.pk, "name": s.get_full_name() or s.username,
                                             "grade": grade, "reason": reason})
                    continue

                compulsory = sorted(table[grade]["compulsory"], key=lambda r: (r.fee_item.sort_order, r.fee_item.name))
                chosen = opt_ins.get(s.pk, set())
                optional = sorted((r for i, r in table[grade]["optional"].items() if i in chosen),
                                  key=lambda r: (r.fee_item.sort_order, r.fee_item.name))
                opt_ins_not_priced += len(chosen - set(table[grade]["optional"]))
                invoice = self._issue(s, term, cls, issued_by, compulsory + optional)
                created.append(invoice.number)
                created_by_grade[grade] += 1

            return {
                "term": term.pk,
                "created": len(created),
                "already_invoiced": already,
                "skipped": {r: skipped[r] for r in SkipReason.ALL if skipped[r]},
                "skipped_total": sum(skipped.values()),
                "created_by_grade": dict(created_by_grade),
                "skipped_by_grade": {g: dict(c) for g, c in skipped_by_grade.items()},
                "skipped_students": skipped_students,
                "opt_ins_not_priced": opt_ins_not_priced,
                "invoice_numbers": created,
            }

    def _issue(self, student, term, school_class, issued_by, rows) -> "Invoice":
        invoice = Invoice(student=student, term=term, school_class=school_class, grade=school_class.grade,
                          issued_by=issued_by)
        invoice.save()  # allocates the number inside this transaction
        InvoiceLine.objects.bulk_create([
            InvoiceLine(invoice=invoice, fee_item=r.fee_item, description=r.fee_item.name,
                        kind=InvoiceLine.Kind.CHARGE, amount=r.amount, created_by=issued_by)
            for r in rows
        ])
        return invoice


class Invoice(models.Model):
    """What one student is billed for one term. Never edited or deleted: void it, or add a line."""

    PREFIX = "INV"

    number = models.CharField(max_length=20, unique=True, editable=False)
    student = models.ForeignKey(User, on_delete=models.PROTECT, related_name="invoices",
                                limit_choices_to={"role": STUDENT})
    term = models.ForeignKey(Term, on_delete=models.PROTECT, related_name="invoices")
    school_class = models.ForeignKey(SchoolClass, on_delete=models.PROTECT, related_name="invoices",
                                     help_text="The student's class when the invoice was issued.")
    grade = models.CharField(max_length=10, choices=Grade.choices,
                             help_text="The class's grade when the invoice was issued.")
    issued_at = models.DateTimeField(default=timezone.now)
    issued_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    voided_at = models.DateTimeField(null=True, blank=True)
    voided_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    void_reason = models.CharField(max_length=300, blank=True)

    objects = InvoiceQuerySet.as_manager()

    VOID_FIELDS = ("voided_at", "voided_by", "void_reason")

    class Meta:
        ordering = ("-issued_at", "-id")
        constraints = [
            models.UniqueConstraint(
                fields=("student", "term"), condition=Q(voided_at__isnull=True), name="one_open_invoice_per_student_term",
                violation_error_message="This student already has an invoice for this term. Void it first.",
            ),
            models.CheckConstraint(
                condition=(Q(voided_at__isnull=True, voided_by__isnull=True, void_reason="")
                           | (Q(voided_at__isnull=False, voided_by__isnull=False) & ~Q(void_reason=""))),
                name="invoice_void_fields_complete",
                violation_error_message="A voided invoice needs who voided it, when, and why.",
            ),
        ]

    def __str__(self) -> str:
        return self.number

    @property
    def is_void(self) -> bool:
        return self.voided_at is not None

    @property
    def total(self) -> Decimal:
        """Charges minus discounts, exact. Uses prefetched lines when present."""
        return self.charges - self.discounts

    @property
    def charges(self) -> Decimal:
        """Sum of charge lines (what was billed before any discount or bursary)."""
        return sum((l.amount for l in self.lines.all() if l.kind == InvoiceLine.Kind.CHARGE), ZERO)

    @property
    def discounts(self) -> Decimal:
        """Sum of discount lines (bursaries, sibling discounts...), as a positive amount."""
        return sum((l.amount for l in self.lines.all() if l.kind == InvoiceLine.Kind.DISCOUNT), ZERO)

    def clean(self):
        if self.student_id and self.student.role != STUDENT:
            raise ValidationError({"student": "Invoices can only be issued to students."})
        if self.school_class_id and self.grade != self.school_class.grade:
            raise ValidationError({"grade": "The grade must match the class it was issued to."})

    def save(self, *args, **kwargs):
        with transaction.atomic():
            if self.pk:
                self._assert_only_voiding()
            else:
                if self.number:
                    # Only the sequence hands out numbers, so a hand-picked one can never jump
                    # ahead, collide later, or leave a gap.
                    raise ValidationError({"number": "Invoice numbers are assigned automatically when it is issued."})
                _lock_term(self.term_id)
                self.number = DocumentSequence.next_number(self.PREFIX, self.term.year)
                try:
                    self.full_clean()
                except ValidationError:
                    self.number = ""  # the transaction rolls back, and the number with it
                    raise
            super().save(*args, **kwargs)

    def _assert_only_voiding(self):
        before = Invoice.objects.filter(pk=self.pk).values().first()
        if before is None:
            raise ImmutableRowError("This invoice no longer exists.")
        for field in self._meta.concrete_fields:
            if field.attname in ("id",) or field.name in self.VOID_FIELDS:
                continue
            if getattr(self, field.attname) != before[field.attname]:
                raise ImmutableRowError(f"Issued invoices cannot be edited ({field.name}). Add an adjustment line.")
        if before["voided_at"] is not None:
            raise ImmutableRowError("This invoice is already void.")

    def delete(self, *args, **kwargs):
        raise ImmutableRowError("Invoices are never deleted. Void it instead.")

    def add_line(self, *, kind, amount, description, created_by, fee_item=None) -> "InvoiceLine":
        """Append an adjustment line (a charge or a discount) to a non-void invoice."""
        with transaction.atomic():
            locked = Invoice.objects.select_for_update().get(pk=self.pk)
            if locked.is_void:
                raise ValidationError({"invoice": "This invoice is void. Adjust the student's current invoice instead."})
            line = InvoiceLine(invoice=locked, kind=kind, amount=amount, description=(description or "").strip(),
                               fee_item=fee_item, created_by=created_by, is_adjustment=True)
            line.save()  # InvoiceLine.save enforces "not void" and "discount <= total"
            return line

    def void(self, *, by, reason) -> "Invoice":
        reason = (reason or "").strip()
        if is_blank_text(reason):  # invisible-only ("\u200b") is blank too (critic round 1 D6)
            raise ValidationError({"reason": "Say why this invoice is being voided."})
        with transaction.atomic():
            locked = Invoice.objects.select_for_update().get(pk=self.pk)
            if locked.is_void:
                raise ValidationError({"invoice": "This invoice is already void."})
            locked.voided_at, locked.voided_by, locked.void_reason = timezone.now(), by, reason[:300]
            locked.save()
        self.refresh_from_db()
        return self


class InvoiceLineQuerySet(AppendOnlyQuerySet):
    def bulk_create(self, objs, *args, **kwargs):
        objs = list(objs)
        invoice_ids = {o.invoice_id for o in objs}
        if any(o.kind == InvoiceLine.Kind.DISCOUNT for o in objs):
            # The "discount <= total" check needs each line in order; InvoiceLine.save does that.
            raise ValidationError({"kind": "Add discounts one at a time (Invoice.add_line)."})
        with transaction.atomic(using=self.db):
            if Invoice.objects.filter(pk__in=invoice_ids, voided_at__isnull=False).exists():
                raise ValidationError({"invoice": "Lines cannot be added to a void invoice."})
            for o in objs:
                o.full_clean(exclude=("invoice",), validate_unique=False, validate_constraints=False)
            return super().bulk_create(objs, *args, **kwargs)


class InvoiceLine(models.Model):
    """One charge or discount on an invoice. Append-only."""

    class Kind(models.TextChoices):
        CHARGE = "charge", "Charge"
        DISCOUNT = "discount", "Discount"

    invoice = models.ForeignKey(Invoice, on_delete=models.PROTECT, related_name="lines")
    fee_item = models.ForeignKey(FeeItem, null=True, blank=True, on_delete=models.PROTECT, related_name="invoice_lines")
    description = models.CharField(max_length=200)
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.CHARGE)
    amount = models.DecimalField(**MONEY, validators=[MinValueValidator(CENTS)])
    created_at = models.DateTimeField(default=timezone.now)
    created_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    is_adjustment = models.BooleanField(
        default=False, editable=False,
        help_text="Added after the invoice was issued (Invoice.add_line). Statements list these as their own entries.",
    )

    objects = InvoiceLineQuerySet.as_manager()

    class Meta:
        ordering = ("invoice", "id")
        constraints = [models.CheckConstraint(condition=Q(amount__gt=0), name="invoice_line_amount_positive")]

    def __str__(self) -> str:
        return f"{self.invoice} {self.kind} {self.description} {self.amount}"

    @property
    def signed_amount(self) -> Decimal:
        return -self.amount if self.kind == self.Kind.DISCOUNT else self.amount

    def clean(self):
        self.description = (self.description or "").strip()
        if not self.description:
            raise ValidationError({"description": "Describe this line, e.g. \"Sibling discount\"."})

    def save(self, *args, **kwargs):
        if self.pk:
            raise ImmutableRowError("Invoice lines cannot be edited. Add another line to correct it.")
        with transaction.atomic():
            # Lock the invoice so two discounts saved at once can't both pass the total check.
            invoice = Invoice.objects.select_for_update().filter(pk=self.invoice_id).first()
            if invoice is not None and invoice.is_void:
                raise ValidationError({"invoice": "Lines cannot be added to a void invoice."})
            self.full_clean()
            if self.kind == self.Kind.DISCOUNT:
                total = invoice.total  # fresh from the database, under the lock
                if self.amount > total:
                    raise ValidationError({"amount": (
                        f"A discount of {self.amount:,.2f} is more than this invoice's total of {total:,.2f}."
                    )})
            super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ImmutableRowError("Invoice lines are never deleted. Add a correcting line instead.")


# ---------------------------------------------------------------------------
# Payments and receipts
# ---------------------------------------------------------------------------


class PaymentMethod(models.TextChoices):
    CASH = "cash", "Cash"
    MPESA = "mpesa", "M-Pesa"
    BANK = "bank", "Bank transfer or deposit"
    CHEQUE = "cheque", "Cheque"
    # Written only by the FeeRecord data migration: money recorded before finance existed.
    OPENING_BALANCE = "opening_balance", "Opening balance (migrated)"


# What the bursar can record by hand. OPENING_BALANCE is deliberately not here.
ENTERABLE_METHODS = (PaymentMethod.CASH, PaymentMethod.MPESA, PaymentMethod.BANK, PaymentMethod.CHEQUE)
REFERENCE_REQUIRED = (PaymentMethod.MPESA, PaymentMethod.BANK, PaymentMethod.CHEQUE)
# Guarded references: one open payment per (reference, student); several students may share
# one transaction (siblings) up to its total. Cheque numbers repeat across banks, so not them.
REFERENCE_UNIQUE = (PaymentMethod.MPESA, PaymentMethod.BANK)
REFERENCE_LABEL = {PaymentMethod.MPESA: "M-Pesa code", PaymentMethod.BANK: "bank reference",
                   PaymentMethod.CHEQUE: "cheque number", PaymentMethod.CASH: "reference"}
MPESA_CODE_LENGTH = 10
# Longest reference stored, after normalise_reference. One number for Payment.reference,
# ReferenceLock.reference and the API serializer, so typable input can never reach the
# database too long for its column (critic round 2 defect A: a pasted bank narration was a 500).
REFERENCE_MAX_LENGTH = 60
EARLIEST_PAID_ON = date(2000, 1, 1)


# Unicode categories that print as nothing or as blank space: space separators (incl. U+00A0),
# line/paragraph separators, control characters (tab, newline) and format characters
# (U+200B zero-width space, U+200D, U+FEFF byte-order mark, U+2060 word joiner...).
_INVISIBLE = {"Zs", "Zl", "Zp", "Cc", "Cf"}


def normalise_reference(method: str, raw) -> str:
    """The form a reference is stored and compared in (owner decision 3, 2026-12-04).

    First NFKC (full-width "ＱＧＨ" -> "QGH"). M-Pesa and bank: every invisible character
    (see _INVISIBLE) removed and upper-cased, so "qgh7 xk2l9p", "QGH7\u200bXK2L9P" and
    "QGH7XK2L9P" are one code and the duplicate guard (a plain DB unique index) sees one.
    Cheque and cash: format characters removed, other blanks collapsed to single spaces.

    Idempotent: one pass can leave a string a second pass would change (upper-casing "ΐ" gives
    a decomposed sequence NFKC recomposes; removing U+200B between a letter and an accent lets
    them compose), so the pass repeats until nothing changes (critic round 3 defect G). The
    stored value, the lock key and the length check therefore always agree.
    """
    text = str(raw or "")
    for _ in range(8):  # converges in 2-3 passes; the bound only guards against a Unicode surprise
        once = _normalise_once(method, text)
        if once == text:
            return once
        text = once
    return text


def _normalise_once(method: str, raw: str) -> str:
    text = unicodedata.normalize("NFKC", raw)
    if method in REFERENCE_UNIQUE:
        return "".join(ch for ch in text if unicodedata.category(ch) not in _INVISIBLE).upper()
    text = "".join(" " if unicodedata.category(ch) in _INVISIBLE - {"Cf"} else ch
                   for ch in text if unicodedata.category(ch) != "Cf")
    return " ".join(text.split())


def normalise_text(raw) -> str:
    """Free text (category names, payees, descriptions) as stored and compared.

    The cheque/cash reference treatment: NFKC, format characters removed (U+200B zero-width
    space, U+FEFF, U+00AD soft hyphen, U+2060...: pasted from WhatsApp or Word, they make
    "Kit​chen" look exactly like "Kitchen"), every other run of blanks one space, repeated
    until stable, so it is idempotent.
    """
    return normalise_reference(PaymentMethod.CASH, raw)


def normalise_multiline_text(raw) -> str:
    """Free text that keeps its line breaks (expense descriptions: owner decision 2026-12-04,
    after critic round 2 L2; an expense is immutable, so a flattened itemised list could never be
    restored). Each line is tidied with normalise_text; line endings become "\\n"; blank lines at
    the ends go and runs of blank lines become one. Idempotent: tidied lines contain no line
    breaks (normalise_text turns them into spaces), so splitting again yields the same lines."""
    lines = [normalise_text(line) for line in str(raw or "").splitlines()]
    out: list[str] = []
    for line in lines:
        if line or (out and out[-1]):
            out.append(line)
    while out and not out[-1]:
        out.pop()
    return "\n".join(out)


def is_blank_text(raw) -> bool:
    """True when nothing visible is left: "", blanks, or only invisible characters ("​").
    Used for void reasons on invoices, payments and expenses; a real reason is stored as typed."""
    return not normalise_text(raw)


def reference_length_problem(method: str, reference) -> str | None:
    """The error for a reference too long to store, or None. `reference` in any form: it is
    measured normalised, so blanks the bursar typed do not count against the limit."""
    stored = normalise_reference(method, reference)
    if len(stored) <= REFERENCE_MAX_LENGTH:
        return None
    label = REFERENCE_LABEL.get(method, "reference")
    return (f"The {label} is {len(stored)} characters; at most {REFERENCE_MAX_LENGTH} fit. "
            "Enter only the code or reference number, not the whole bank narration.")


class ReferenceLock(models.Model):
    """One row per M-Pesa code / bank reference ever recorded: the row a split payment locks.

    Two bursars splitting one transaction at once both lock this row first (select_for_update),
    so the second waits, then sees the first part and cannot push the sum past the total.
    A plain row lock, not an advisory lock, so it is the same mechanism as DocumentSequence.
    Keyed on the normalised reference alone: M-Pesa and bank share one namespace (an M-Pesa
    paybill shows its code on the bank statement), so the same code entered once as M-Pesa and
    once as bank takes the same lock and meets the same duplicate and split rules.
    """

    reference = models.CharField(max_length=REFERENCE_MAX_LENGTH, unique=True)

    def __str__(self) -> str:
        return self.reference


class DuplicateIdempotencyKey(Exception):
    """A payment (or expense) with this Idempotency-Key already exists; `existing` is that row."""

    def __init__(self, existing):
        super().__init__(str(existing))
        self.existing = existing


class PaymentQuerySet(AppendOnlyQuerySet):
    def bulk_create(self, objs, *args, **kwargs):
        # bulk_create skips save(): no receipt number, no reference checks.
        raise ImmutableRowError("Payments are recorded one at a time, each with its own receipt number.")

    bulk_create.queryset_only = True

    def open(self):
        return self.filter(voided_at__isnull=True)


def _today():
    return timezone.localdate()


class Payment(models.Model):
    """Money received from (or on behalf of) one student. One row, one numbered receipt.

    Never edited or deleted after posting; a mistake is voided (with a reason) and re-entered.
    What the payment paid off is not stored: finance/allocation.py derives it, oldest debt
    first, every time it is shown, so voiding anything needs no repair of stored state.
    """

    PREFIX = "RCT"
    Method = PaymentMethod

    receipt_number = models.CharField(max_length=20, unique=True, editable=False)
    student = models.ForeignKey(User, on_delete=models.PROTECT, related_name="payments",
                                limit_choices_to={"role": STUDENT})
    amount = models.DecimalField(**MONEY, validators=[MinValueValidator(CENTS)])
    method = models.CharField(max_length=20, choices=PaymentMethod.choices)
    reference = models.CharField(
        max_length=REFERENCE_MAX_LENGTH, blank=True,
        help_text="M-Pesa code, bank reference or cheque number. Required except for cash.",
    )
    paid_on = models.DateField(default=_today, help_text="The day the money was received. Not in the future.")
    received_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    note = models.CharField(max_length=300, blank=True)
    transaction_total = models.DecimalField(
        **MONEY, null=True, blank=True, validators=[MinValueValidator(CENTS)],
        help_text="M-Pesa and bank only: the whole transaction's amount. One payment split between siblings "
                  "is several receipts with the same reference and total; their amounts never add up to more. "
                  "Defaults to this payment's amount.",
    )
    # Opening balances only: the migrated invoice this money was recorded against before
    # finance existed. The allocation pays that invoice first, so per-term figures survive
    # the migration unchanged. Ordinary payments never carry it (oldest debt first).
    applies_to = models.ForeignKey(Invoice, null=True, blank=True, on_delete=models.PROTECT,
                                   related_name="opening_payments", editable=False)
    idempotency_key = models.CharField(
        max_length=64, blank=True, editable=False,
        help_text="The Idempotency-Key header of the request that recorded it, so a double submit returns "
                  "this receipt instead of creating a second one.",
    )
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    voided_at = models.DateTimeField(null=True, blank=True)
    voided_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    void_reason = models.CharField(max_length=300, blank=True)

    objects = PaymentQuerySet.as_manager()

    VOID_FIELDS = ("voided_at", "voided_by", "void_reason")

    class Meta:
        ordering = ("-paid_on", "-id")
        constraints = [
            # Method is not part of the key: M-Pesa and bank are one reference namespace.
            models.UniqueConstraint(
                fields=("reference", "student"),
                condition=Q(voided_at__isnull=True, method__in=list(REFERENCE_UNIQUE)),
                name="unique_open_payment_reference_per_student",
                violation_error_message="This reference is already on a receipt for this student.",
            ),
            models.CheckConstraint(
                condition=(Q(method__in=list(REFERENCE_UNIQUE), transaction_total__gte=F("amount"))
                           | (~Q(method__in=list(REFERENCE_UNIQUE)) & Q(transaction_total__isnull=True))),
                name="payment_transaction_total_valid",
                violation_error_message="M-Pesa and bank payments carry a transaction total of at least their "
                                        "amount; other methods carry none.",
            ),
            models.UniqueConstraint(
                fields=("idempotency_key",), condition=~Q(idempotency_key=""), name="unique_payment_idempotency_key",
            ),
            models.CheckConstraint(condition=Q(amount__gt=0), name="payment_amount_positive"),
            models.CheckConstraint(
                condition=Q(method__in=[PaymentMethod.CASH, PaymentMethod.OPENING_BALANCE]) | ~Q(reference=""),
                name="payment_reference_required",
                violation_error_message="A reference is required for M-Pesa, bank and cheque payments.",
            ),
            models.CheckConstraint(
                condition=Q(applies_to__isnull=True) | Q(method=PaymentMethod.OPENING_BALANCE),
                name="payment_applies_to_only_opening_balance",
            ),
            models.CheckConstraint(
                condition=(Q(voided_at__isnull=True, voided_by__isnull=True, void_reason="")
                           | (Q(voided_at__isnull=False, voided_by__isnull=False) & ~Q(void_reason=""))),
                name="payment_void_fields_complete",
                violation_error_message="A voided payment needs who voided it, when, and why.",
            ),
        ]

    def __str__(self) -> str:
        return self.receipt_number

    @property
    def is_void(self) -> bool:
        return self.voided_at is not None

    def siblings(self):
        """Other open M-Pesa or bank payments carrying the same reference (a split), oldest first.

        Either method: a code entered as M-Pesa and later as bank is the same transaction.
        """
        if self.method not in REFERENCE_UNIQUE or not self.reference:
            return []
        return list(Payment.objects.open().filter(method__in=REFERENCE_UNIQUE, reference=self.reference)
                    .exclude(pk=self.pk).select_related("student").order_by("id"))

    def normalise(self):
        """Put client input in stored form. Idempotent; clean() and idempotency replays use it."""
        self.reference = normalise_reference(self.method, self.reference)
        self.note = (self.note or "").strip()
        if self.method in REFERENCE_UNIQUE and self.transaction_total is None:
            self.transaction_total = self.amount

    def check_reference_length(self):
        """Refuse a reference longer than REFERENCE_MAX_LENGTH (in stored, normalised form)."""
        if problem := reference_length_problem(self.method, self.reference):
            raise ValidationError({"reference": problem})

    def clean(self):
        errors = {}
        if self.student_id and self.student.role != STUDENT:
            errors["student"] = "Payments can only be recorded for students."
        if self.method == PaymentMethod.OPENING_BALANCE:
            errors["method"] = ("Opening balances come only from the fee-record migration. "
                                "Record the payment as cash, M-Pesa, bank or cheque.")
        self.normalise()
        label = REFERENCE_LABEL.get(self.method, "reference")
        if self.transaction_total is not None and self.method not in REFERENCE_UNIQUE:
            errors["transaction_total"] = "Only M-Pesa and bank payments carry a transaction total."
        if self.method in REFERENCE_REQUIRED and not self.reference:
            errors["reference"] = f"Enter the {label}. It is required for {self.get_method_display()} payments."
        elif self.method == PaymentMethod.MPESA and not (
            len(self.reference) == MPESA_CODE_LENGTH and self.reference.isascii() and self.reference.isalnum()
        ):
            errors["reference"] = (f"An M-Pesa code is {MPESA_CODE_LENGTH} letters and digits, like QGH7XK2L9P. "
                                   f'"{self.reference}" is not.')
        elif self.method in REFERENCE_UNIQUE and (problem := self.split_problem()):
            errors.update(problem)
        if self.paid_on and self.paid_on > _today():
            errors["paid_on"] = (f"{self.paid_on:%d %b %Y} is in the future. Enter the day the money was "
                                 "actually received.")
        elif self.paid_on and self.paid_on < EARLIEST_PAID_ON:
            # Almost certainly a typo (1027 for 2027), and it would open a receipt series for that year.
            errors["paid_on"] = f"{self.paid_on:%d %b %Y} is too far back. Check the year."
        if errors:
            raise ValidationError(errors)

    def split_problem(self) -> dict | None:
        """Owner decision 5: the guarded sibling split. None when this part may be recorded.

        - never the same reference twice for one student (among open payments);
        - every part of one reference carries the same transaction total;
        - the open parts never add up to more than that total.
        Authoritative only under the ReferenceLock row lock taken in save().
        """
        if self.amount is None or self.transaction_total is None:
            return None
        label = REFERENCE_LABEL[self.method]
        name = f"{label[0].upper()}{label[1:]} {self.reference}"
        if self.amount > self.transaction_total:
            return {"amount": f"{self.amount:,.2f} is more than the transaction total of {self.transaction_total:,.2f}."}
        parts = self.siblings()
        if not parts:
            return None
        listed = ", ".join(f"{p.receipt_number} ({p.student.get_full_name() or p.student.username}, "
                           f"{p.amount:,.2f})" for p in parts)
        mine = [p for p in parts if p.student_id == self.student_id]
        if mine:
            return {"reference": (f"{name} is already on receipt {mine[0].receipt_number} "
                                  f"({mine[0].get_method_display()}, {mine[0].paid_on:%d %b %Y}) for this student. "
                                  "Void that receipt first if it was entered by mistake.")}
        total = parts[0].transaction_total
        if any(p.transaction_total != total for p in parts) or self.transaction_total != total:
            return {"transaction_total": (f"{name} is already on receipt(s) {listed} with a transaction total of "
                                          f"{total:,.2f}. A split must use that same total.")}
        used = sum((p.amount for p in parts), ZERO)
        if used + self.amount > total:
            return {"amount": (f"{name} totals {total:,.2f}; receipt(s) {listed} already use {used:,.2f}, "
                               f"so at most {total - used:,.2f} is left.")}
        return None

    def save(self, *args, **kwargs):
        if self.pk:
            with transaction.atomic():
                self._assert_only_voiding()
                return super().save(*args, **kwargs)
        if self.receipt_number:
            raise ValidationError({"receipt_number": "Receipt numbers are assigned automatically."})
        with transaction.atomic():
            self.normalise()
            # Before the lock: the lock row's column is as long as ours, so an over-long
            # reference must be refused here as a ValidationError, never reach the INSERT
            # below as a DataError (HTTP 500).
            self.check_reference_length()
            if self.method in REFERENCE_UNIQUE and self.reference:
                # Serialise every write for this reference: the split checks in clean() then
                # see all committed parts, so two parallel parts cannot overshoot the total.
                ReferenceLock.objects.select_for_update().get_or_create(reference=self.reference)
            try:
                self.full_clean(exclude=("receipt_number",))
            except ValidationError:
                # A parallel request with this key may have committed after the view looked it
                # up. Validation then reports its row as a clash (the unique key, or "void that
                # receipt first" for its M-Pesa code): hand back that receipt to replay instead.
                self._raise_same_key()
                raise
            # Allocated inside this transaction: if the insert below fails, the increment
            # rolls back with it and the number is handed out again (no gaps).
            self.receipt_number = DocumentSequence.next_number(self.PREFIX, self.paid_on.year)
            try:
                with transaction.atomic():
                    super().save(*args, **kwargs)
            except IntegrityError:
                # Lost a race against a concurrent insert that passed the same checks.
                self.receipt_number, self.pk = "", None
                self._raise_conflict()
                raise

    def _raise_same_key(self):
        if self.idempotency_key:
            existing = Payment.objects.filter(idempotency_key=self.idempotency_key).first()
            if existing is not None:
                raise DuplicateIdempotencyKey(existing) from None

    def _raise_conflict(self):
        self._raise_same_key()
        if self.method in REFERENCE_UNIQUE and (problem := self.split_problem()):
            raise ValidationError(problem)

    def _assert_only_voiding(self):
        before = Payment.objects.filter(pk=self.pk).values().first()
        if before is None:
            raise ImmutableRowError("This payment no longer exists.")
        for field in self._meta.concrete_fields:
            if field.attname == "id" or field.name in self.VOID_FIELDS:
                continue
            if getattr(self, field.attname) != before[field.attname]:
                raise ImmutableRowError(f"Recorded payments cannot be edited ({field.name}). Void it and record it again.")
        if before["voided_at"] is not None:
            raise ImmutableRowError("This payment is already void.")

    def delete(self, *args, **kwargs):
        raise ImmutableRowError("Payments are never deleted. Void it instead.")

    def void(self, *, by, reason) -> "Payment":
        reason = (reason or "").strip()
        if is_blank_text(reason):  # invisible-only ("\u200b") is blank too (critic round 1 D6)
            raise ValidationError({"reason": "Say why this payment is being voided."})
        with transaction.atomic():
            # The row lock makes a second, concurrent void wait, then see voided_at and refuse.
            locked = Payment.objects.select_for_update().get(pk=self.pk)
            if locked.is_void:
                raise ValidationError({"payment": f"Receipt {locked.receipt_number} is already void."})
            locked.voided_at, locked.voided_by, locked.void_reason = timezone.now(), by, reason[:300]
            locked.save()
        self.refresh_from_db()
        return self


class MigratedFeeRecord(models.Model):
    """Audit trail of the FeeRecord -> finance migration: one row per FeeRecord (partly) moved.

    `fee_record_id` is a plain integer, not a foreign key, so this history outlives the
    FeeRecord table (dropped in the last Phase 5 item). A FeeRecord with no row here was not
    migrated at all; `manage.py fee_records_report` lists those with the reason. Outcomes
    (owner decision 4, 2026-12-04):
      - complete: an invoice for amount_due (`invoice`) and, if anything was paid, an
        opening-balance payment earmarked to it.
      - kept_finance_invoice: finance had already billed that student + term, so that invoice
        stays the bill and amount_due is NOT migrated; amount_paid moved as an opening balance
        earmarked to the existing invoice (`payment.applies_to`). `invoice` stays empty.
      - awaiting_class: the student had no class, so no invoice could be issued; amount_paid
        moved as an opening-balance credit (no earmark) and amount_due waits. Once the
        student is in a class, `fee_records_report --migrate` issues the invoice and this row
        becomes `complete`. `fee_records_report --check` fails while any row waits with due > 0.
    Only finance/fee_records.py (historical models) writes or updates these rows.
    """

    class Outcome(models.TextChoices):
        COMPLETE = "complete", "Invoice and payment migrated"
        KEPT_FINANCE_INVOICE = "kept_finance_invoice", "Finance invoice kept; only the money moved"
        AWAITING_CLASS = "awaiting_class", "Money moved as credit; amount due waits for a class"

    fee_record_id = models.PositiveIntegerField(unique=True)
    student = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    term = models.ForeignKey(Term, on_delete=models.PROTECT, related_name="+")
    amount_due = models.DecimalField(max_digits=12, decimal_places=2)
    amount_paid = models.DecimalField(max_digits=12, decimal_places=2)
    outcome = models.CharField(max_length=30, choices=Outcome.choices, default=Outcome.COMPLETE)
    # The invoice the migration issued (complete only). Migrated invoices never lock a fee table.
    invoice = models.OneToOneField(Invoice, null=True, blank=True, on_delete=models.PROTECT,
                                   related_name="migrated_from")
    payment = models.OneToOneField(Payment, null=True, blank=True, on_delete=models.PROTECT,
                                   related_name="migrated_from")
    migrated_at = models.DateTimeField(default=timezone.now)

    objects = AppendOnlyQuerySet.as_manager()

    class Meta:
        ordering = ("fee_record_id",)

    def __str__(self) -> str:
        return f"FeeRecord #{self.fee_record_id} -> invoice {self.invoice_id}"


# ---------------------------------------------------------------------------
# Expenses (money the school pays out)
# ---------------------------------------------------------------------------


class ExpenseCategory(models.Model):
    """What an expense was for: Salaries, Food, Maintenance... The bursar adds and renames them.

    Lifecycle (owner decision, 2026-12-04): a category that any expense uses (void or not) is
    never deleted; it is deactivated instead, which hides it from new entries and from the
    default category list but keeps it on old expenses and in reports. It can be reactivated.
    An unused category may be deleted. Names are unique ignoring case.
    """

    # blank=True only so clean() gives the one friendly message; the check constraint refuses "".
    name = models.CharField(max_length=80, blank=True)
    is_active = models.BooleanField(
        default=True, help_text="Inactive categories stay on old expenses but cannot be chosen for new ones.")
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        ordering = ("name",)
        verbose_name_plural = "expense categories"
        constraints = [
            models.UniqueConstraint(Lower("name"), name="unique_expense_category_name_ci"),
            models.CheckConstraint(condition=~Q(name=""), name="expense_category_name_required"),
        ]

    def __str__(self) -> str:
        return self.name

    def is_used(self) -> bool:
        return bool(self.pk) and self.expenses.exists()

    def _name_taken_message(self) -> str | None:
        other = ExpenseCategory.objects.filter(name__iexact=self.name).exclude(pk=self.pk).first()
        if other is None:
            return None
        state = "" if other.is_active else " (inactive: reactivate it instead)"
        return f'There is already a category called "{other.name}"{state}. Use that one.'

    NAME_MAX_LENGTH = 80

    def normalise(self):
        """Stored form of the name (normalise_text): NFKC, invisible characters removed, blanks
        collapsed, idempotent. So "Kit​chen" is "Kitchen" and meets the duplicate check (D3).

        The length is checked on this form: NFKC can make a name longer ("…" -> "...", "ﷺ" ->
        18 characters), so a name measured raw could reach the database too long for its
        column (critic round 1 D1).
        """
        self.name = normalise_text(self.name)

    def clean(self):
        self.normalise()
        if not self.name:
            raise ValidationError({"name": "Give the category a name, e.g. \"Maintenance\"."})
        if len(self.name) > self.NAME_MAX_LENGTH:
            raise ValidationError({"name": (
                f"The name is {len(self.name)} characters once tidied up; at most {self.NAME_MAX_LENGTH} fit. "
                "Use a shorter name.")})
        if taken := self._name_taken_message():
            raise ValidationError({"name": taken})

    def save(self, *args, **kwargs):
        try:
            with transaction.atomic():
                # clean() gives the field-keyed message; the Lower(name) constraint is the
                # backstop for two bursars adding "Fuel" and "fuel" at the same moment.
                self.full_clean(exclude=("name",), validate_constraints=False)  # clean() owns the name
                super().save(*args, **kwargs)
        except IntegrityError:
            if taken := self._name_taken_message():
                raise ValidationError({"name": taken}) from None
            raise

    def delete(self, *args, **kwargs):
        with transaction.atomic():
            # The same row lock Expense.save takes: an expense being recorded in this category
            # finishes first (and is counted below), or waits and then finds the category gone (D4).
            if self.pk is None or not ExpenseCategory.objects.select_for_update().filter(pk=self.pk).exists():
                raise ValidationError({"category": "That category no longer exists."})
            count = self.expenses.count()
            if count:
                raise ValidationError({"category": (
                    f'"{self.name}" is used by {count} expense{"" if count == 1 else "s"} (void ones count too), so '
                    "it cannot be deleted. Deactivate it instead: it then disappears from new entries but stays on "
                    "old expenses and in reports."
                )})
            return super().delete(*args, **kwargs)


class ExpenseMethod(models.TextChoices):
    """How the school paid. The same four as payments (no opening balance)."""

    CASH = "cash", "Cash"
    MPESA = "mpesa", "M-Pesa"
    BANK = "bank", "Bank transfer"
    CHEQUE = "cheque", "Cheque"


EXPENSE_REFERENCE_REQUIRED = (ExpenseMethod.MPESA, ExpenseMethod.BANK, ExpenseMethod.CHEQUE)
PAYEE_MAX_LENGTH = 200
EXPENSE_DESCRIPTION_MAX_LENGTH = 500
RECEIPT_URL_MAX_LENGTH = 500


class ExpenseQuerySet(AppendOnlyQuerySet):
    def bulk_create(self, objs, *args, **kwargs):
        # bulk_create skips save(): no voucher number, no checks.
        raise ImmutableRowError("Expenses are recorded one at a time, each with its own voucher number.")

    bulk_create.queryset_only = True

    def open(self):
        return self.filter(voided_at__isnull=True)


class Expense(models.Model):
    """Money the school paid out. One row, one numbered payment voucher (PV-<year>-NNNNN).

    Never edited or deleted after posting; a mistake is voided (with a reason) and re-entered.
    A voided expense keeps its voucher number, so the PV series never has a hole.
    """

    PREFIX = "PV"
    Method = ExpenseMethod

    voucher_number = models.CharField(max_length=20, unique=True, editable=False)
    category = models.ForeignKey(ExpenseCategory, on_delete=models.PROTECT, related_name="expenses")
    amount = models.DecimalField(**MONEY, validators=[MinValueValidator(CENTS)])
    paid_on = models.DateField(default=_today, help_text="The day the money was paid out. Not in the future.")
    # payee and description: blank=True only so clean() gives one friendly message; the check
    # constraints below refuse "" in the database.
    payee = models.CharField(max_length=PAYEE_MAX_LENGTH, blank=True, help_text="Who was paid: a person or a business.")
    method = models.CharField(max_length=20, choices=ExpenseMethod.choices)
    reference = models.CharField(
        max_length=REFERENCE_MAX_LENGTH, blank=True,
        help_text="M-Pesa code, bank reference or cheque number. Required except for cash. Not unique: one "
                  "transfer can pay several bills.",
    )
    description = models.CharField(max_length=EXPENSE_DESCRIPTION_MAX_LENGTH, blank=True,
                                   help_text="What the money was for.")
    receipt_url = models.URLField(
        max_length=RECEIPT_URL_MAX_LENGTH, blank=True, validators=[validate_image_host],
        help_text="Optional: a photo of the supplier's receipt, uploaded to cloud storage (https, allowed host).",
    )
    recorded_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    idempotency_key = models.CharField(
        max_length=64, blank=True, editable=False,
        help_text="The Idempotency-Key header of the request that recorded it, so a double submit returns "
                  "this voucher instead of creating a second one.",
    )
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    voided_at = models.DateTimeField(null=True, blank=True)
    voided_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    void_reason = models.CharField(max_length=300, blank=True)

    objects = ExpenseQuerySet.as_manager()

    VOID_FIELDS = ("voided_at", "voided_by", "void_reason")

    class Meta:
        ordering = ("-paid_on", "-id")
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=0), name="expense_amount_positive"),
            models.CheckConstraint(
                condition=Q(method=ExpenseMethod.CASH) | ~Q(reference=""),
                name="expense_reference_required",
                violation_error_message="A reference is required for M-Pesa, bank and cheque expenses.",
            ),
            models.CheckConstraint(condition=~Q(payee=""), name="expense_payee_required"),
            models.CheckConstraint(condition=~Q(description=""), name="expense_description_required"),
            models.UniqueConstraint(
                fields=("idempotency_key",), condition=~Q(idempotency_key=""), name="unique_expense_idempotency_key",
            ),
            models.CheckConstraint(
                condition=(Q(voided_at__isnull=True, voided_by__isnull=True, void_reason="")
                           | (Q(voided_at__isnull=False, voided_by__isnull=False) & ~Q(void_reason=""))),
                name="expense_void_fields_complete",
                violation_error_message="A voided expense needs who voided it, when, and why.",
            ),
        ]

    def __str__(self) -> str:
        return self.voucher_number

    @property
    def is_void(self) -> bool:
        return self.voided_at is not None

    @property
    def has_receipt(self) -> bool:
        return bool(self.receipt_url)

    def normalise(self):
        """Put client input in stored form. Idempotent; clean() and idempotency replays use it."""
        self.reference = normalise_reference(self.method, self.reference)
        # Invisible characters removed and blanks collapsed (normalise_text), so "Ju​ma"
        # is stored as "Juma" and ?payee=juma finds it (critic round 1 D5). Lengths are then
        # measured on this form by full_clean in save().
        self.payee = normalise_text(self.payee)
        self.description = normalise_multiline_text(self.description)  # keeps line breaks (L2)
        self.receipt_url = (self.receipt_url or "").strip()

    def check_reference_length(self):
        """Refuse a reference longer than REFERENCE_MAX_LENGTH (in stored, normalised form)."""
        if problem := reference_length_problem(self.method, self.reference):
            raise ValidationError({"reference": problem})

    def clean(self):
        errors = {}
        self.normalise()
        if not self.payee:
            errors["payee"] = "Enter who was paid (a person or a business)."
        if not self.description:
            errors["description"] = "Say what the money was for, e.g. \"Repaired the Grade 4 classroom door\"."
        if self.category_id and not self.pk and not self.category.is_active:
            errors["category"] = (f'"{self.category}" is inactive. Choose an active category, '
                                  "or reactivate this one first.")
        label = REFERENCE_LABEL.get(self.method, "reference")
        if self.method in EXPENSE_REFERENCE_REQUIRED and not self.reference:
            errors["reference"] = f"Enter the {label}. It is required for {self.get_method_display()} expenses."
        elif self.method == ExpenseMethod.MPESA and not (
            len(self.reference) == MPESA_CODE_LENGTH and self.reference.isascii() and self.reference.isalnum()
        ):
            errors["reference"] = (f"An M-Pesa code is {MPESA_CODE_LENGTH} letters and digits, like QGH7XK2L9P. "
                                   f'"{self.reference}" is not.')
        if self.paid_on and self.paid_on > _today():
            errors["paid_on"] = (f"{self.paid_on:%d %b %Y} is in the future. Enter the day the money was "
                                 "actually paid out.")
        elif self.paid_on and self.paid_on < EARLIEST_PAID_ON:
            # Almost certainly a typo (1027 for 2027), and it would open a voucher series for that year.
            errors["paid_on"] = f"{self.paid_on:%d %b %Y} is too far back. Check the year."
        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        if self.pk:
            with transaction.atomic():
                self._assert_only_voiding()
                return super().save(*args, **kwargs)
        if self.voucher_number:
            raise ValidationError({"voucher_number": "Voucher numbers are assigned automatically."})
        with transaction.atomic():
            self.normalise()
            # A too-long reference is a ValidationError here, never a DataError (HTTP 500) at the INSERT.
            self.check_reference_length()
            if self.category_id is not None:
                # Lock the category row until this insert commits. ExpenseCategory.delete takes
                # the same lock, so a delete racing the first expense in a category either waits
                # and then sees it in use, or wins and this insert sees the category gone: a 400
                # either way, never a foreign-key error at commit (critic round 1 D4). The fresh
                # row also means the "active" check reads the committed state.
                locked = ExpenseCategory.objects.select_for_update().filter(pk=self.category_id).first()
                if locked is None:
                    raise ValidationError({"category": "That category no longer exists. Choose another one."})
                self.category = locked
            if self.idempotency_key:
                # A parallel request with this key may have committed while we waited for the
                # lock: hand back its voucher (the view replays it) rather than a unique-key error.
                existing = Expense.objects.filter(idempotency_key=self.idempotency_key).first()
                if existing is not None:
                    raise DuplicateIdempotencyKey(existing)
            self.full_clean(exclude=("voucher_number",))
            # Allocated inside this transaction: if the insert below fails, the increment rolls
            # back with it and the number is handed out again (no gaps).
            self.voucher_number = DocumentSequence.next_number(self.PREFIX, self.paid_on.year)
            try:
                with transaction.atomic():
                    super().save(*args, **kwargs)
            except IntegrityError:
                # Lost a race: the same Idempotency-Key was inserted by a parallel request.
                self.voucher_number, self.pk = "", None
                if self.idempotency_key:
                    existing = Expense.objects.filter(idempotency_key=self.idempotency_key).first()
                    if existing is not None:
                        raise DuplicateIdempotencyKey(existing) from None
                raise

    def _assert_only_voiding(self):
        before = Expense.objects.filter(pk=self.pk).values().first()
        if before is None:
            raise ImmutableRowError("This expense no longer exists.")
        for field in self._meta.concrete_fields:
            if field.attname == "id" or field.name in self.VOID_FIELDS:
                continue
            if getattr(self, field.attname) != before[field.attname]:
                raise ImmutableRowError(
                    f"Recorded expenses cannot be edited ({field.name}). Void it and record it again.")
        if before["voided_at"] is not None:
            raise ImmutableRowError("This expense is already void.")

    def delete(self, *args, **kwargs):
        raise ImmutableRowError("Expenses are never deleted. Void it instead.")

    def void(self, *, by, reason) -> "Expense":
        reason = (reason or "").strip()
        if is_blank_text(reason):  # invisible-only ("\u200b") is blank too (critic round 1 D6)
            raise ValidationError({"reason": "Say why this expense is being voided."})
        with transaction.atomic():
            # The row lock makes a second, concurrent void wait, then see voided_at and refuse.
            locked = Expense.objects.select_for_update().get(pk=self.pk)
            if locked.is_void:
                raise ValidationError({"expense": f"Voucher {locked.voucher_number} is already void."})
            locked.voided_at, locked.voided_by, locked.void_reason = timezone.now(), by, reason[:300]
            locked.save()
        self.refresh_from_db()
        return self
