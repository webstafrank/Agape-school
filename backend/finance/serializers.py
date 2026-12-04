"""Thin serializers: shape and type-check input, then hand off to the models, which own the rules."""
from django.contrib.auth import get_user_model
from rest_framework import serializers

from school.models import Term

from .ledger import payment_allocation
from .models import (
    CENTS,
    ENTERABLE_METHODS,
    EXPENSE_DESCRIPTION_MAX_LENGTH,
    PAYEE_MAX_LENGTH,
    RECEIPT_URL_MAX_LENGTH,
    REFERENCE_MAX_LENGTH,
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
    grade_label,
    reference_length_problem,
)

User = get_user_model()

MONEY_FIELD = {"max_digits": 12, "decimal_places": 2, "min_value": CENTS}


class StrictPrimaryKeyRelatedField(serializers.PrimaryKeyRelatedField):
    """An id must be a whole number (or a string of digits). DRF's default coerces 1.5 and
    True to 1, which would quietly bill or copy the wrong term instead of saying so."""

    default_error_messages = {**serializers.PrimaryKeyRelatedField.default_error_messages,
                              "incorrect_type": "Send the id as a whole number."}

    def to_internal_value(self, data):
        if isinstance(data, bool) or not (
            isinstance(data, int) or (isinstance(data, str) and data.isascii() and data.isdigit())
        ):
            self.fail("incorrect_type", data_type=type(data).__name__)
        return super().to_internal_value(data)


class StrictCharField(serializers.CharField):
    """Text must arrive as text. DRF's CharField turns 5 into "5" and True into "True", which
    would quietly store a number as a category name or a void reason (critic round 1 D6)."""

    default_error_messages = {**serializers.CharField.default_error_messages, "not_text": "Send this as text."}

    def to_internal_value(self, data):
        if not isinstance(data, str):
            self.fail("not_text")
        return super().to_internal_value(data)


class StrictModelSerializer(serializers.ModelSerializer):
    serializer_related_field = StrictPrimaryKeyRelatedField


def display_name(user) -> str | None:
    return (user.get_full_name() or user.username) if user else None


class FeeItemSerializer(StrictModelSerializer):
    in_use = serializers.SerializerMethodField()

    class Meta:
        model = FeeItem
        fields = ("id", "name", "description", "is_optional", "is_active", "sort_order", "in_use")
        # Case-insensitive uniqueness is checked by FeeItem.clean, with a field-keyed message.
        extra_kwargs = {"name": {"validators": []}}

    def get_in_use(self, obj) -> bool:
        return obj.is_used()


class FeeStructureSerializer(StrictModelSerializer):
    amount = serializers.DecimalField(**MONEY_FIELD)
    grade_label = serializers.SerializerMethodField()
    term_label = serializers.CharField(source="term.__str__", read_only=True)
    fee_item_name = serializers.CharField(source="fee_item.name", read_only=True)
    is_optional = serializers.BooleanField(source="fee_item.is_optional", read_only=True)
    locked = serializers.SerializerMethodField()

    class Meta:
        model = FeeStructure
        fields = ("id", "term", "term_label", "grade", "grade_label", "fee_item", "fee_item_name", "is_optional",
                  "amount", "locked")

    def get_grade_label(self, obj) -> str:
        return grade_label(obj.grade)

    def get_locked(self, obj) -> bool:
        cache = self.context.setdefault("_locked", {})
        if obj.term_id not in cache:
            cache[obj.term_id] = FeeStructure.objects.locked_grades(obj.term_id)
        return obj.grade in cache[obj.term_id]


class CopyFeeStructuresSerializer(serializers.Serializer):
    from_term = StrictPrimaryKeyRelatedField(queryset=Term.objects.all())
    to_term = StrictPrimaryKeyRelatedField(queryset=Term.objects.all())


class StudentFeeOptionSerializer(StrictModelSerializer):
    student = StrictPrimaryKeyRelatedField(queryset=User.objects.filter(role="student"))
    student_name = serializers.SerializerMethodField()
    fee_item_name = serializers.CharField(source="fee_item.name", read_only=True)
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = StudentFeeOption
        fields = ("id", "student", "student_name", "fee_item", "fee_item_name", "created_at", "created_by_name")
        read_only_fields = ("created_at",)

    def get_student_name(self, obj):
        return display_name(obj.student)

    def get_created_by_name(self, obj):
        return display_name(obj.created_by)


class StudentListSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    school_class = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ("id", "username", "name", "school_class")
        read_only_fields = fields

    def get_name(self, obj):
        return display_name(obj)

    def get_school_class(self, obj):
        cls = getattr(getattr(obj, "student_profile", None), "school_class", None)
        if cls is None:
            return None
        return {"id": cls.pk, "name": cls.name, "grade": cls.grade, "grade_label": grade_label(cls.grade), "year": cls.year}


class InvoiceLineSerializer(StrictModelSerializer):
    amount = serializers.DecimalField(**MONEY_FIELD)
    fee_item = StrictPrimaryKeyRelatedField(queryset=FeeItem.objects.all(), required=False, allow_null=True)
    fee_item_name = serializers.CharField(source="fee_item.name", read_only=True, default=None)
    signed_amount = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = InvoiceLine
        fields = ("id", "kind", "description", "fee_item", "fee_item_name", "amount", "signed_amount",
                  "created_at", "created_by_name")
        read_only_fields = ("created_at",)
        extra_kwargs = {"kind": {"required": True}, "description": {"required": True}}

    def get_created_by_name(self, obj):
        return display_name(obj.created_by)


class InvoiceSerializer(StrictModelSerializer):
    student = serializers.SerializerMethodField()
    school_class = serializers.SerializerMethodField()
    term = serializers.SerializerMethodField()
    grade_label = serializers.SerializerMethodField()
    lines = InvoiceLineSerializer(many=True, read_only=True)
    charges = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)
    discounts = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)
    total = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)
    issued_by_name = serializers.SerializerMethodField()
    voided = serializers.BooleanField(source="is_void", read_only=True)
    voided_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = ("id", "number", "student", "school_class", "grade", "grade_label", "term", "issued_at",
                  "issued_by_name", "lines", "charges", "discounts", "total", "voided", "voided_at", "voided_by_name", "void_reason")
        read_only_fields = fields

    def get_student(self, obj):
        return {"id": obj.student_id, "name": display_name(obj.student), "username": obj.student.username}

    def get_school_class(self, obj):
        return {"id": obj.school_class_id, "name": obj.school_class.name}

    def get_term(self, obj):
        return {"id": obj.term_id, "label": str(obj.term), "year": obj.term.year}

    def get_grade_label(self, obj):
        return grade_label(obj.grade)

    def get_issued_by_name(self, obj):
        return display_name(obj.issued_by)

    def get_voided_by_name(self, obj):
        return display_name(obj.voided_by)


class GenerateInvoicesSerializer(serializers.Serializer):
    term = StrictPrimaryKeyRelatedField(queryset=Term.objects.all())
    student = StrictPrimaryKeyRelatedField(
        queryset=User.objects.filter(role="student"), required=False, allow_null=True,
        error_messages={"does_not_exist": "No student with that id."},
    )


class VoidSerializer(serializers.Serializer):
    reason = StrictCharField(max_length=300, allow_blank=True, required=False, default="")


# ---------------------------------------------------------------------------
# Payments
# ---------------------------------------------------------------------------


class PaymentCreateSerializer(serializers.Serializer):
    """What the bursar types. Every rule (references, duplicates, dates) is Payment.clean's."""

    student = StrictPrimaryKeyRelatedField(
        queryset=User.objects.filter(role="student"), error_messages={"does_not_exist": "No student with that id."},
    )
    amount = serializers.DecimalField(**MONEY_FIELD)
    method = serializers.CharField(max_length=20)
    # The real limit (REFERENCE_MAX_LENGTH) applies to the stored, normalised form in validate();
    # this raw cap only bounds the request, with room for blanks the bursar typed between groups.
    reference = serializers.CharField(max_length=4 * REFERENCE_MAX_LENGTH, allow_blank=True, required=False,
                                      default="")
    paid_on = serializers.DateField(required=False)
    note = serializers.CharField(max_length=300, allow_blank=True, required=False, default="")
    transaction_total = serializers.DecimalField(
        **MONEY_FIELD, required=False, allow_null=True, default=None,
        help_text="M-Pesa and bank: the whole transaction when it is split between siblings (default: amount).")

    def validate_method(self, value):
        if value == PaymentMethod.OPENING_BALANCE:
            raise serializers.ValidationError(
                "Opening balances come only from the fee-record migration. Record cash, M-Pesa, bank or cheque.")
        if value not in ENTERABLE_METHODS:
            raise serializers.ValidationError(f'Unknown method "{value}". Use one of: {", ".join(ENTERABLE_METHODS)}.')
        return value

    def validate(self, attrs):
        if problem := reference_length_problem(attrs["method"], attrs.get("reference", "")):
            raise serializers.ValidationError({"reference": [problem]})
        return attrs


class PaymentSerializer(serializers.ModelSerializer):
    """A payment as the bursar and admin see it, with what it paid off right now.

    `allocation` is derived (finance/allocation.py), so it can change after the payment was
    recorded: a credit pays the next invoice issued, and voiding an invoice or another
    payment moves money. The view passes every student's account in `context["accounts"]`
    so a list costs a fixed number of queries.
    """

    student = serializers.SerializerMethodField()
    method_label = serializers.CharField(source="get_method_display", read_only=True)
    received_by_name = serializers.SerializerMethodField()
    voided = serializers.BooleanField(source="is_void", read_only=True)
    voided_by_name = serializers.SerializerMethodField()
    allocation = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = ("id", "receipt_number", "student", "amount", "method", "method_label", "reference", "paid_on",
                  "transaction_total", "received_by_name", "note", "created_at", "voided", "voided_at",
                  "voided_by_name", "void_reason",
                  "allocation")
        read_only_fields = fields

    def get_student(self, obj):
        return {"id": obj.student_id, "name": display_name(obj.student), "username": obj.student.username}

    def get_received_by_name(self, obj):
        return display_name(obj.received_by)

    def get_voided_by_name(self, obj):
        return display_name(obj.voided_by)

    def get_allocation(self, obj):
        return payment_allocation(self.context["accounts"][obj.student_id], obj.pk)


class ReceiptSerializer(PaymentSerializer):
    """A student's own receipt: no internal note or void details (void receipts are never listed)."""

    class Meta(PaymentSerializer.Meta):
        fields = ("id", "receipt_number", "student", "amount", "method", "method_label", "reference", "paid_on",
                  "transaction_total", "received_by_name", "created_at", "allocation")
        read_only_fields = fields


# ---------------------------------------------------------------------------
# Expenses
# ---------------------------------------------------------------------------


class ExpenseCategorySerializer(StrictModelSerializer):
    """`expense_count` counts every expense in the category, void ones too: any of them blocks
    deletion. `can_delete` is the same fact as a flag for the UI."""

    # Tidying, blanks, the length of the stored form and case-insensitive uniqueness are
    # ExpenseCategory.clean's, with bursar-friendly field-keyed messages. The raw cap only
    # bounds the request (room for blanks and invisible characters that get removed).
    name = StrictCharField(max_length=4 * ExpenseCategory.NAME_MAX_LENGTH, allow_blank=True, trim_whitespace=False)
    expense_count = serializers.SerializerMethodField()
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = ExpenseCategory
        fields = ("id", "name", "is_active", "created_at", "expense_count", "can_delete")
        read_only_fields = ("created_at",)

    def get_expense_count(self, obj) -> int:
        # Annotated by the view's queryset (one query for the whole list); counted for a fresh row.
        count = getattr(obj, "expense_count", None)
        return obj.expenses.count() if count is None else count

    def get_can_delete(self, obj) -> bool:
        return not self.get_expense_count(obj)


class ExpenseCreateSerializer(serializers.Serializer):
    """What the bursar types. Every rule (category active, references, dates, receipt link) is Expense.clean's."""

    category = StrictPrimaryKeyRelatedField(
        queryset=ExpenseCategory.objects.all(), error_messages={"does_not_exist": "No category with that id."},
    )
    amount = serializers.DecimalField(**MONEY_FIELD)
    method = serializers.ChoiceField(
        choices=ExpenseMethod.choices,
        error_messages={"invalid_choice": f'Unknown method "{{input}}". Use one of: {", ".join(ExpenseMethod.values)}.'},
    )
    # The real limit applies to the stored, normalised form in validate(), as for payments.
    reference = StrictCharField(max_length=4 * REFERENCE_MAX_LENGTH, allow_blank=True, required=False,
                                default="")
    paid_on = serializers.DateField(required=False)
    # Blank is allowed here so the model gives the bursar-friendly message.
    payee = StrictCharField(max_length=PAYEE_MAX_LENGTH, allow_blank=True)
    description = StrictCharField(max_length=EXPENSE_DESCRIPTION_MAX_LENGTH, allow_blank=True)
    receipt_url = StrictCharField(max_length=RECEIPT_URL_MAX_LENGTH, allow_blank=True, required=False,
                                  default="")

    def validate(self, attrs):
        if problem := reference_length_problem(attrs["method"], attrs.get("reference", "")):
            raise serializers.ValidationError({"reference": [problem]})
        return attrs


class ExpenseSerializer(serializers.ModelSerializer):
    category = serializers.SerializerMethodField()
    method_label = serializers.CharField(source="get_method_display", read_only=True)
    has_receipt = serializers.BooleanField(read_only=True)
    recorded_by_name = serializers.SerializerMethodField()
    voided = serializers.BooleanField(source="is_void", read_only=True)
    voided_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Expense
        fields = ("id", "voucher_number", "category", "amount", "paid_on", "payee", "method", "method_label",
                  "reference", "description", "receipt_url", "has_receipt", "recorded_by_name", "created_at",
                  "voided", "voided_at", "voided_by_name", "void_reason")
        read_only_fields = fields

    def get_category(self, obj):
        return {"id": obj.category_id, "name": obj.category.name, "is_active": obj.category.is_active}

    def get_recorded_by_name(self, obj):
        return display_name(obj.recorded_by)

    def get_voided_by_name(self, obj):
        return display_name(obj.voided_by)


class FeeRowSerializer(serializers.Serializer):
    """/api/school/fees/ rows: exactly the fields FeeRecordSerializer had, values from finance.ledger.fee_rows."""

    id = serializers.IntegerField()
    student = serializers.IntegerField()
    term = serializers.IntegerField()
    term_label = serializers.CharField()
    amount_due = serializers.CharField()
    amount_paid = serializers.CharField()
    balance = serializers.CharField()
    updated_at = serializers.CharField()

