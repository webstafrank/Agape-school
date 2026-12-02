from rest_framework.permissions import SAFE_METHODS, BasePermission

from school.permissions import ADMIN, BURSAR, RoleIn, role_of

# Who may reach the finance API at all. Staff and students are not on it, so they get 403.
FINANCE_ROLES = (BURSAR, ADMIN)


class AdminReadOnly(BasePermission):
    """Admins see finance data but never change it; only the bursar writes."""

    message = "Administrators have read-only access to finance. Ask the bursar to make changes."

    def has_permission(self, request, view):
        return role_of(request.user) != ADMIN or request.method in SAFE_METHODS


FINANCE_PERMISSIONS = (RoleIn, AdminReadOnly)
