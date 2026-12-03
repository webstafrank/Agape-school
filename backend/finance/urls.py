from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.include_root_view = False
router.register("fee-items", views.FeeItemViewSet, basename="fee-item")
router.register("fee-structures", views.FeeStructureViewSet, basename="fee-structure")
router.register("fee-options", views.StudentFeeOptionViewSet, basename="fee-option")
router.register("students", views.StudentListViewSet, basename="finance-student")
router.register("invoices", views.InvoiceViewSet, basename="invoice")

urlpatterns = [path("setup-status/", views.SetupStatusView.as_view(), name="finance-setup-status"), *router.urls]
