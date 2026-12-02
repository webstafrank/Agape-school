"""Thin serializers: shape and type-check input, then hand off to the models, which own the rules."""
from django.contrib.auth import get_user_model
from rest_framework import serializers

from school.models import Term

from .models import CENTS, FeeItem, FeeStructure, Invoice, InvoiceLine, StudentFeeOption, grade_label

User = get_user_model()

MONEY_FIELD = {"max_digits": 12, "decimal_places": 2, "min_value": CENTS}


def display_name(user) -> str | None:
    return (user.get_full_name() or user.username) if user else None


class FeeItemSerializer(serializers.ModelSerializer):
    in_use = serializers.SerializerMethodField()

    class Meta:
        model = FeeItem
        fields = ("id", "name", "description", "is_optional", "is_active", "sort_order", "in_use")
        # Case-insensitive uniqueness is checked by FeeItem.clean, with a field-keyed message.
        extra_kwargs = {"name": {"validators": []}}

    def get_in_use(self, obj) -> bool:
        return obj.is_used()


class FeeStructureSerializer(serializers.ModelSerializer):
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
    from_term = serializers.PrimaryKeyRelatedField(queryset=Term.objects.all())
    to_term = serializers.PrimaryKeyRelatedField(queryset=Term.objects.all())


class StudentFeeOptionSerializer(serializers.ModelSerializer):
    student = serializers.PrimaryKeyRelatedField(queryset=User.objects.filter(role="student"))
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


class InvoiceLineSerializer(serializers.ModelSerializer):
    amount = serializers.DecimalField(**MONEY_FIELD)
    fee_item = serializers.PrimaryKeyRelatedField(queryset=FeeItem.objects.all(), required=False, allow_null=True)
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


class InvoiceSerializer(serializers.ModelSerializer):
    student = serializers.SerializerMethodField()
    school_class = serializers.SerializerMethodField()
    term = serializers.SerializerMethodField()
    grade_label = serializers.SerializerMethodField()
    lines = InvoiceLineSerializer(many=True, read_only=True)
    total = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)
    issued_by_name = serializers.SerializerMethodField()
    voided = serializers.BooleanField(source="is_void", read_only=True)
    voided_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = ("id", "number", "student", "school_class", "grade", "grade_label", "term", "issued_at",
                  "issued_by_name", "lines", "total", "voided", "voided_at", "voided_by_name", "void_reason")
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
    term = serializers.PrimaryKeyRelatedField(queryset=Term.objects.all())
    student = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(role="student"), required=False, allow_null=True,
        error_messages={"does_not_exist": "No student with that id."},
    )


class VoidSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=300, allow_blank=True, required=False, default="")

