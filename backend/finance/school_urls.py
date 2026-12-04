"""/api/school/fees/: the student portal's Fees route, served from finance.

Mounted under api/school/ in config/urls.py, next to school.urls, so the URL the frontend
calls never changed. It lives here, not in school/, because school must not import finance.
"""
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.include_root_view = False
router.register("fees", views.SchoolFeesViewSet, basename="fee")

urlpatterns = router.urls
