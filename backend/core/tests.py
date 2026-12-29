import pytest
from django.db import InterfaceError, OperationalError, connections
from django.urls import reverse
from rest_framework.test import APIClient


def test_health_is_public_and_ok():
    resp = APIClient().get(reverse("health"))
    assert resp.status_code == 200
    assert resp.data == {"status": "ok"}


def test_readiness_is_public_and_uses_a_new_connection(db, monkeypatch):
    # A connection already open has no client-side time limit: a frozen database would hang it.
    def held(*args, **kwargs):
        raise AssertionError("the probe used the request's own connection")

    opened = []
    current = connections["default"]
    connect = type(current).get_new_connection
    with monkeypatch.context() as patch:  # undone before the db fixture cleans up
        patch.setattr(current, "cursor", held)
        patch.setattr(type(current), "get_new_connection", lambda self, params: opened.append(1) or connect(self, params))
        resp = APIClient().get(reverse("ready"))
    assert opened == [1]
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}
    assert "no-store" in resp["Cache-Control"]


@pytest.mark.parametrize("error", [OperationalError, InterfaceError])
def test_readiness_is_503_without_details_when_the_database_is_down(db, monkeypatch, caplog, error):
    def refuse(*args, **kwargs):
        raise error('connection to "db.internal" failed for user "agape"')

    monkeypatch.setattr(type(connections["default"]), "get_new_connection", refuse)
    resp = APIClient().get(reverse("ready"))
    assert resp.status_code == 503
    assert resp.json() == {"status": "unavailable"}
    assert "no-store" in resp["Cache-Control"]
    assert "db.internal" in caplog.text  # the reason is in the log, for us only
    # The liveness probe must stay up, or the platform restarts a healthy app in a loop.
    assert APIClient().get(reverse("health")).status_code == 200


def test_unknown_api_url_returns_json_404(client, db):
    resp = client.get("/api/does-not-exist/")
    assert resp.status_code == 404
    assert resp["Content-Type"] == "application/json"
    assert resp.json() == {"detail": "Not found."}


def test_non_api_404_keeps_django_page(client, db):
    resp = client.get("/no-such-page/")
    assert resp.status_code == 404
    assert "application/json" not in resp["Content-Type"]


def test_api_500_is_json_without_details(rf):
    from core.views import server_error

    resp = server_error(rf.get("/api/school/results/"))
    assert resp.status_code == 500
    assert resp["Content-Type"] == "application/json"
    assert b"Traceback" not in resp.content and b"detail" in resp.content


def test_unhandled_api_exception_returns_json_500(client, db, settings, monkeypatch):
    from core import views

    def boom(self, request):
        raise RuntimeError("secret internal detail")

    monkeypatch.setattr(views.HealthView, "get", boom)
    client.raise_request_exception = False
    resp = client.get("/api/health/")
    assert resp.status_code == 500
    assert resp.json()["detail"].startswith("Something went wrong")
    assert b"secret internal detail" not in resp.content


# validate_image_host must judge the host a BROWSER opens (WHATWG URL), not only what Python's
# urlparse says. They disagree on backslashes ("evil.com\@res.cloudinary.com": Python sees host
# res.cloudinary.com, a browser goes to evil.com) and on stripped whitespace, so anything that
# could make them disagree, and any userinfo ("user:pw@"), is refused (expense critic round 1 D2).
ALLOWED = "res.cloudinary.com"


@pytest.mark.parametrize("url", [
    f"https://evil.com\\@{ALLOWED}/x.jpg",
    f"https://evil.com\\\\@{ALLOWED}/x.jpg",
    f"https://user:pw@{ALLOWED}/x.jpg",
    f"https://user@{ALLOWED}/x.jpg",
    f"https://@{ALLOWED}/x.jpg",
    f"https://{ALLOWED}@evil.com/x.jpg",
    f"https://evil.com%5C@{ALLOWED}/x.jpg",
    f"https://{ALLOWED}\\x.jpg",
    f"https:\\\\{ALLOWED}/x.jpg",
    f"https://evil.com\t@{ALLOWED}/x.jpg",
    f"https://evil.com\n@{ALLOWED}/x.jpg",
    f"https://{ALLOWED}/x.jpg​",
    f"https://{ALLOWED} /x.jpg",
])
def test_image_host_refuses_urls_a_browser_could_read_as_another_host(settings, url):
    from django.core.exceptions import ValidationError

    from core.validators import validate_image_host

    settings.MEDIA_IMAGE_HOSTS = [ALLOWED]
    with pytest.raises(ValidationError):
        validate_image_host(url)


@pytest.mark.parametrize("url", [
    f"https://{ALLOWED}/njy6wgkg/image/upload/v1/receipts/pv-1.jpg",
    f"https://{ALLOWED.upper()}/njy6wgkg/image/upload/x.jpg",
    f"https://{ALLOWED}:443/njy6wgkg/video/upload/so_1/clip.jpg",
    f"https://{ALLOWED}/njy6wgkg/image/upload/l_text:Arial_20:a@b/x.jpg",  # "@" in the PATH is fine
])
def test_image_host_still_accepts_plain_links(settings, url):
    from core.validators import validate_image_host

    settings.MEDIA_IMAGE_HOSTS = [ALLOWED]
    validate_image_host(url)


OURS = f"https://{ALLOWED}/njy6wgkg/image/upload"


@pytest.mark.parametrize("url", [
    f"https://{ALLOWED}/someone-else/image/upload/x.jpg",
    f"https://{ALLOWED}/njy6wgkg2/image/upload/x.jpg",
    f"https://{ALLOWED}/NJY6WGKG/image/upload/x.jpg",
    f"https://{ALLOWED}/njy6wgkg/image/fetch/https://evil.example/x.jpg",  # any website's picture
    f"https://{ALLOWED}//njy6wgkg/image/upload/x.jpg",
    f"{OURS}/../../../someone-else/image/upload/x.jpg",
    f"{OURS}/%2e%2e/%2E%2E/%2e./someone-else/image/upload/x.jpg",
    f"{OURS}/../fetch/https://evil.example/x.jpg",
    f"{OURS}/..%2f..%2f..%2fsomeone-else/image/upload/x.jpg",
    f"{OURS}/%252e%252e/%252e%252e/%252e%252e/someone-else/image/upload/x.jpg",
    f"{OURS}/l_fetch:aHR0cHM6Ly9ldmlsLmV4YW1wbGUveC5qcGc/fl_layer_apply/v1/ours.png",  # evil.example on top of ours
    f"{OURS}/u_fetch:aHR0cHM6Ly9ldmlsLmV4YW1wbGUveC5qcGc/fl_layer_apply/v1/ours.png",
    f"{OURS}/w_9,L%5Ffetch%3AaHR0/fl_layer_apply/v1/ours.png",
    f"https://{ALLOWED}/njy6wgkg/video/upload/l_fetch:aHR0/v1/ours.jpg",
    f"https://{ALLOWED}:8443/njy6wgkg/image/upload/x.jpg",
    f"https://{ALLOWED}:abc/njy6wgkg/image/upload/x.jpg",
    f"https://[{ALLOWED}/njy6wgkg/image/upload/x.jpg",  # was an unhandled ValueError
    "https://lh3.googleusercontent.com/pw/../a/x",
    "https://lh3.googleusercontent.com/a/x",
])
def test_images_must_come_from_the_schools_own_account(url):
    from django.core.exceptions import ValidationError

    from core.validators import validate_image_host

    with pytest.raises(ValidationError):
        validate_image_host(url)


def test_the_message_says_where_to_upload():
    from django.core.exceptions import ValidationError

    from core.validators import validate_image_host

    with pytest.raises(ValidationError, match="school's own Cloudinary account"):
        validate_image_host(f"https://{ALLOWED}/someone-else/image/upload/x.jpg")


def test_the_site_and_the_api_allow_the_same_image_paths(settings):
    # Two copies of one rule (Python here, TypeScript on the site). If they drift, admins can save
    # links that then show as broken pictures.
    import re

    source = (settings.BASE_DIR.parent / "frontend/src/lib/mediaHosts.ts").read_text()
    block = re.search(r"IMAGE_PATH_PREFIXES[^=]*= \{(.*?)\n\};", source, re.S).group(1)
    site = {host: tuple(re.findall(r'"([^"]+)"', paths)) for host, paths in re.findall(r'"([^"]+)": \[([^\]]*)\]', block)}
    assert site == settings.MEDIA_IMAGE_PATH_PREFIXES


# ---- Shared cache for rate limits (settings.CACHES, core/migrations/0001_cache_table.py) ----

def test_migrate_creates_the_cache_table(db):
    from django.db import connection

    assert "django_cache" in connection.introspection.table_names()


def test_database_cache_works_on_the_migrated_table(db):
    # The production cache backend, on the table migrate made: what DRF throttles use.
    from django.core.cache.backends.db import DatabaseCache

    cache = DatabaseCache("django_cache", {})
    cache.set("throttle_login_account_probe", [1.0, 2.0], 60)
    assert cache.get("throttle_login_account_probe") == [1.0, 2.0]
