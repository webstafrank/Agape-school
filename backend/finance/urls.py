from django.urls import path
from rest_framework.routers import DefaultRouter

from . import report_views, views

router = DefaultRouter()
router.include_root_view = False
router.register("fee-items", views.FeeItemViewSet, basename="fee-item")
router.register("fee-structures", views.FeeStructureViewSet, basename="fee-structure")
router.register("fee-options", views.StudentFeeOptionViewSet, basename="fee-option")
router.register("students", views.StudentListViewSet, basename="finance-student")
router.register("invoices", views.InvoiceViewSet, basename="invoice")
router.register("payments", views.PaymentViewSet, basename="payment")
router.register("expenses", views.ExpenseViewSet, basename="expense")
router.register("expense-categories", views.ExpenseCategoryViewSet, basename="expense-category")
# Students only, their own rows.
router.register("me/receipts", views.MyReceiptViewSet, basename="my-receipt")

urlpatterns = [
    path("setup-status/", views.SetupStatusView.as_view(), name="finance-setup-status"),
    path("students/<int:pk>/statement/", views.StudentStatementView.as_view(), name="finance-student-statement"),
    path("reports/cashbook/", report_views.CashbookView.as_view(), name="finance-report-cashbook"),
    path("reports/balances/", report_views.BalancesView.as_view(), name="finance-report-balances"),
    path("me/statement/", views.MyStatementView.as_view(), name="finance-my-statement"),
    *router.urls,
]
