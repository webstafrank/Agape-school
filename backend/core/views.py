import logging
from contextlib import closing

from django.db import Error as DatabaseError
from django.db import connection
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

logger = logging.getLogger(__name__)


class HealthView(APIView):
    """Public liveness probe used by deploy verification."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    def get(self, request: Request) -> Response:
        return Response({"status": "ok"})


class ReadyView(APIView):
    """Can the app do real work? 200 when the database answers, 503 when it does not.

    For an outside uptime monitor. The platform healthcheck stays on /api/health/: restarting
    the app does not fix a database outage. Not rate limited, because the limits are counted in
    the same database.
    """

    permission_classes = (AllowAny,)
    authentication_classes = ()

    def get(self, request: Request) -> Response:
        try:
            # A new connection each time: connect_timeout (settings.py) bounds it. On one that is
            # already open, a frozen database would hold this request, and its thread, indefinitely.
            with closing(connection.copy()) as probe, probe.cursor() as cursor:
                cursor.execute("SELECT 1")
        except DatabaseError as error:
            # The reason names the database host and user: for the log, never for the caller.
            logger.error("Readiness check failed: %s: %s", type(error).__name__, error)
            return self._answer("unavailable", 503)
        return self._answer("ok", 200)

    @staticmethod
    def _answer(status: str, code: int) -> Response:
        return Response({"status": status}, status=code, headers={"Cache-Control": "no-store"})


# --- Error handlers (used when DEBUG=False) ----------------------------------
# API clients always get JSON, never Django's HTML error pages; other paths
# (e.g. /admin/) keep Django's defaults.

from django.http import JsonResponse  # noqa: E402
from django.views import defaults  # noqa: E402


def _is_api(request) -> bool:
    return request.path.startswith("/api/")


def not_found(request, exception=None):
    if _is_api(request):
        return JsonResponse({"detail": "Not found."}, status=404)
    return defaults.page_not_found(request, exception)


def server_error(request):
    if _is_api(request):
        # No details: they could leak internals. The server log has the traceback.
        return JsonResponse({"detail": "Something went wrong on our side. Please try again."}, status=500)
    return defaults.server_error(request)
