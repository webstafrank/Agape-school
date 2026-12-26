"""Sign-in rate limits.

Two limits apply to every sign-in attempt (settings REST_FRAMEWORK throttle rates):

- ``login`` (per client IP, loose): stops one machine spraying many accounts.
  Loose because a computer lab or the school Wi-Fi puts a whole class behind
  one public IP, and they all sign in at the start of a lesson.
- ``login_account`` (per username, strict): stops guessing one person's
  password, whichever IPs the guesses come from.

Django admin's own sign-in form (/admin/login/) gets the same two limits through
``throttled_login`` and shares their counts, so it is not a side door around them.
"""
import hashlib
import unicodedata
from functools import wraps
from types import SimpleNamespace

from django.http import HttpResponse
from rest_framework.throttling import SimpleRateThrottle


def account_key(username) -> str | None:
    """A stable, fixed-length cache key for a submitted username, or None if there is none.

    NFKC + casefold so "Dave", "DAVE" and "ｄａｖｅ" share one budget (over-grouping
    only makes the limit stricter). Hashed so any length or character is a safe key.
    """
    # Accept exactly what DRF's CharField accepts (str, int, float; never bool), so a
    # JSON number that signs in as "2024001" counts against account "2024001" too.
    if isinstance(username, bool) or not isinstance(username, (str, int, float)):
        return None
    normalized = unicodedata.normalize("NFKC", str(username)).strip().casefold()
    if not normalized:
        return None
    return hashlib.sha256(normalized.encode()).hexdigest()


class LoginAccountThrottle(SimpleRateThrottle):
    scope = "login_account"

    def get_cache_key(self, request, view):
        data = request.data
        ident = account_key(data.get("username") if hasattr(data, "get") else None)
        if ident is None:
            return None  # nothing to guess against; the per-IP limit still applies
        return self.cache_format % {"scope": self.scope, "ident": ident}


class LoginIPThrottle(SimpleRateThrottle):
    """Per-IP sign-in limit for non-DRF views.

    Same scope and cache key as the API sign-in's ScopedRateThrottle(scope="login")
    for an anonymous client, so both forms draw on one budget per IP.
    """

    scope = "login"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


def throttled_login(view_func):
    """Apply the API's sign-in limits to a plain Django login view (the admin's).

    Only POSTs count: showing the form is free. The throttles read the username
    from the form and the client IP from META and headers (honouring NUM_PROXIES), via a
    stand-in object, so Django's own request body is left untouched for the view.
    """

    @wraps(view_func)
    def wrapper(request, *args, **kwargs):
        if request.method == "POST":
            probe = SimpleNamespace(data=request.POST, META=request.META, headers=request.headers)
            for throttle in (LoginIPThrottle(), LoginAccountThrottle()):
                if not throttle.allow_request(probe, None):
                    return HttpResponse("Too many sign-in attempts. Wait a minute and try again.",
                                        status=429, content_type="text/plain; charset=utf-8")
        return view_func(request, *args, **kwargs)

    return wrapper
