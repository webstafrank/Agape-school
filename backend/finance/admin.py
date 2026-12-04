from django.contrib import admin

from .models import (
    DocumentSequence,
    Expense,
    ExpenseCategory,
    FeeItem,
    FeeStructure,
    Invoice,
    InvoiceLine,
    MigratedFeeRecord,
    Payment,
    StudentFeeOption,
)


class ReadOnlyAdmin(admin.ModelAdmin):
    """Posted finance records: visible in Django admin, never added, changed or deleted there."""

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(FeeItem)
class FeeItemAdmin(admin.ModelAdmin):
    list_display = ("name", "is_optional", "is_active", "sort_order")
    list_filter = ("is_optional", "is_active")
    search_fields = ("name",)


@admin.register(FeeStructure)
class FeeStructureAdmin(admin.ModelAdmin):
    # Saves and deletes go through FeeStructure.save/delete, which refuse locked grades.
    list_display = ("term", "grade", "fee_item", "amount")
    list_filter = ("term", "grade")
    actions = None  # the bulk "delete selected" action would bypass the per-row message

    def has_delete_permission(self, request, obj=None):
        if obj is not None and FeeStructure.objects.locked_for(obj.term_id, obj.grade):
            return False
        return super().has_delete_permission(request, obj)


@admin.register(StudentFeeOption)
class StudentFeeOptionAdmin(admin.ModelAdmin):
    list_display = ("student", "fee_item", "created_at", "created_by")
    list_filter = ("fee_item",)
    search_fields = ("student__username", "student__first_name", "student__last_name")
    readonly_fields = ("created_at", "created_by")

    def has_change_permission(self, request, obj=None):
        return obj is None  # list view only; opt-ins are added or removed, never edited

    def save_model(self, request, obj, form, change):
        obj.created_by = request.user
        super().save_model(request, obj, form, change)


class InvoiceLineInline(admin.TabularInline):
    model = InvoiceLine
    extra = 0
    can_delete = False
    fields = ("kind", "description", "fee_item", "amount", "created_at", "created_by")
    readonly_fields = fields

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(Invoice)
class InvoiceAdmin(ReadOnlyAdmin):
    list_display = ("number", "student", "term", "grade", "school_class", "issued_at", "voided_at")
    list_filter = ("term", "grade")
    search_fields = ("number", "student__username", "student__first_name", "student__last_name")
    inlines = (InvoiceLineInline,)


@admin.register(InvoiceLine)
class InvoiceLineAdmin(ReadOnlyAdmin):
    list_display = ("invoice", "kind", "description", "amount", "created_at")
    list_filter = ("kind",)
    search_fields = ("invoice__number", "description")


@admin.register(DocumentSequence)
class DocumentSequenceAdmin(ReadOnlyAdmin):
    list_display = ("prefix", "year", "last_value")


@admin.register(Payment)
class PaymentAdmin(ReadOnlyAdmin):
    # Recorded and voided only through the finance API (Payment.save / Payment.void).
    list_display = ("receipt_number", "student", "amount", "method", "reference", "paid_on", "voided_at")
    list_filter = ("method",)
    search_fields = ("receipt_number", "reference", "student__username", "student__first_name", "student__last_name")
    actions = None


@admin.register(MigratedFeeRecord)
class MigratedFeeRecordAdmin(ReadOnlyAdmin):
    list_display = ("fee_record_id", "student", "term", "amount_due", "amount_paid", "invoice", "payment", "migrated_at")
    actions = None


@admin.register(ExpenseCategory)
class ExpenseCategoryAdmin(admin.ModelAdmin):
    # Saves go through ExpenseCategory.save (trimmed, case-insensitive unique names). Deleting a
    # used category is refused by ExpenseCategory.delete and, on any other path, by PROTECT.
    list_display = ("name", "is_active", "created_at")
    list_filter = ("is_active",)
    search_fields = ("name",)
    actions = None  # the bulk "delete selected" action would skip the per-row message

    def has_delete_permission(self, request, obj=None):
        if obj is not None and obj.is_used():
            return False
        return super().has_delete_permission(request, obj)


@admin.register(Expense)
class ExpenseAdmin(ReadOnlyAdmin):
    # Recorded and voided only through the finance API (Expense.save / Expense.void).
    list_display = ("voucher_number", "paid_on", "category", "payee", "amount", "method", "reference", "voided_at")
    list_filter = ("category", "method")
    search_fields = ("voucher_number", "payee", "reference", "description")
    actions = None
