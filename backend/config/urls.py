"""URL configuration for config project."""
from django.contrib import admin
from django.urls import include, path
from rest_framework_simplejwt.views import TokenVerifyView

from accounts.throttles import throttled_login
from accounts.views import MeView, PasswordChangeView, RoleTokenObtainPairView, StampedTokenRefreshView
from core.views import HealthView, ReadyView

urlpatterns = [
    # Same sign-in limits as the API (accounts/throttles.py); must precede admin/.
    path('admin/login/', throttled_login(admin.site.login)),
    path('admin/', admin.site.urls),
    # Public health probe
    path('api/health/', HealthView.as_view(), name='health'),
    # Public readiness probe: also asks the database (for uptime monitors)
    path('api/ready/', ReadyView.as_view(), name='ready'),
    # JWT auth
    path('api/auth/token/', RoleTokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('api/auth/token/refresh/', StampedTokenRefreshView.as_view(), name='token_refresh'),
    path('api/auth/token/verify/', TokenVerifyView.as_view(), name='token_verify'),
    # Admissions (public, create-only)
    path('api/admissions/', include('admissions.urls')),
    # News & events (public, read-only, published posts only)
    path('api/news/', include('news.urls')),
    # Gallery (public, read-only, admin-approved media only)
    path('api/gallery/', include('gallery.urls')),
    # School records for the portals (authenticated, role-scoped)
    path('api/school/', include('school.urls')),
    # Student portal fee balances (/api/school/fees/), served from finance invoices + payments
    path('api/school/', include('finance.school_urls')),
    # Admin portal (role=admin only)
    path('api/admin/', include('adminapi.urls')),
    # Finance (bursar full access, admin read-only, everyone else 403)
    path('api/finance/', include('finance.urls')),
    # Current user
    path('api/auth/me/', MeView.as_view(), name='me'),
    # Change own password
    path('api/auth/password/', PasswordChangeView.as_view(), name='password_change'),
]

handler404 = 'core.views.not_found'
handler500 = 'core.views.server_error'
