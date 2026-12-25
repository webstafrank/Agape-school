from rest_framework import permissions
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .serializers import PasswordChangeSerializer, RoleTokenObtainPairSerializer, UserSerializer
from .throttles import LoginAccountThrottle
from .tokens import StampedTokenRefreshSerializer, tokens_for


class RoleTokenObtainPairView(TokenObtainPairView):
    serializer_class = RoleTokenObtainPairSerializer
    # Loose per-IP limit plus a strict per-account limit (accounts/throttles.py).
    throttle_classes = (ScopedRateThrottle, LoginAccountThrottle)
    throttle_scope = "login"


class MeView(APIView):
    """Return the authenticated user's own profile (used for portal routing)."""

    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request: Request) -> Response:
        return Response(UserSerializer(request.user).data)


class PasswordChangeView(APIView):
    """POST /api/auth/password/ — change your own password (current password required)."""

    permission_classes = (permissions.IsAuthenticated,)
    # Per signed-in user: checking the current password is a guessing surface too.
    throttle_classes = (ScopedRateThrottle,)
    throttle_scope = "password_change"

    def post(self, request: Request) -> Response:
        serializer = PasswordChangeSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        # Every other session is now signed out (accounts/tokens.py); keep this one signed in.
        return Response({"detail": "Password changed.", **tokens_for(user)})


class StampedTokenRefreshView(TokenRefreshView):
    serializer_class = StampedTokenRefreshSerializer
