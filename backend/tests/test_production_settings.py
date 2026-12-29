"""The production branch of config/settings.py: fails closed, and is secure when it starts.

Each case imports the settings in a fresh process with a controlled environment
(the suite itself runs on the development branch, config/test_settings.py), so
this is exactly what happens when gunicorn starts on Railway. DJANGO_ENV_FILE
points at nothing, so a developer's backend/.env cannot leak into the result.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent

PROD = {
    "SECRET_KEY": "test-only-" + "k3Y9" * 15,  # 70 chars, varied; never a real key
    "ALLOWED_HOSTS": "api.agape.example",
    "CORS_ALLOWED_ORIGINS": "https://agape.example",
    "NUM_PROXIES": "1",
    "DATABASE_URL": "postgres://u:p@db.invalid:5432/agape",
}

REPORT = """
import json, logging, django
django.setup()
from django.conf import settings as s
print(json.dumps({
    "DEBUG": s.DEBUG,
    "ALLOWED_HOSTS": s.ALLOWED_HOSTS,
    "CORS_ALLOWED_ORIGINS": s.CORS_ALLOWED_ORIGINS,
    "NUM_PROXIES": s.REST_FRAMEWORK["NUM_PROXIES"],
    "SECURE_SSL_REDIRECT": s.SECURE_SSL_REDIRECT,
    "SECURE_REDIRECT_EXEMPT": s.SECURE_REDIRECT_EXEMPT,
    "SECURE_PROXY_SSL_HEADER": s.SECURE_PROXY_SSL_HEADER,
    "SESSION_COOKIE_SECURE": s.SESSION_COOKIE_SECURE,
    "CSRF_COOKIE_SECURE": s.CSRF_COOKIE_SECURE,
    "SECURE_HSTS_SECONDS": s.SECURE_HSTS_SECONDS,
    "CACHE": s.CACHES["default"]["BACKEND"],
    "STATICFILES": s.STORAGES["staticfiles"]["BACKEND"],
    "MIDDLEWARE": s.MIDDLEWARE,
    "STATIC_ROOT": str(s.STATIC_ROOT),
    "CONN_HEALTH_CHECKS": s.DATABASES["default"]["CONN_HEALTH_CHECKS"],
    "CACHE_MAX_ENTRIES": s.CACHES["default"].get("OPTIONS", {}).get("MAX_ENTRIES"),
    "DB_CONNECT_TIMEOUT": s.DATABASES["default"].get("OPTIONS", {}).get("connect_timeout"),
    "DB_OPTIONS": s.DATABASES["default"].get("OPTIONS", {}).get("options"),
}))
logging.getLogger("django.request").error("probe-traceback-reaches-the-log")
logging.getLogger("django.security.DisallowedHost").error("probe-bad-host-is-quiet")
"""


def run(env: dict, code: str = REPORT, args=()):
    clean = {
        "PATH": os.environ.get("PATH", ""),
        "DJANGO_SETTINGS_MODULE": "config.settings",
        "DJANGO_ENV_FILE": str(BACKEND / "no-such-env-file"),
        **env,
    }
    cmd = [sys.executable, *(args or ["-c", code])]
    return subprocess.run(cmd, cwd=BACKEND, env=clean, capture_output=True, text=True, timeout=60)


def settings_for(env: dict) -> dict:
    res = run(env)
    assert res.returncode == 0, res.stderr
    return json.loads(res.stdout)


def test_production_settings_are_secure():
    s = settings_for(PROD)
    assert s["DEBUG"] is False
    assert s["SECURE_SSL_REDIRECT"] and s["SESSION_COOKIE_SECURE"] and s["CSRF_COOKIE_SECURE"]
    assert s["SECURE_PROXY_SSL_HEADER"] == ["HTTP_X_FORWARDED_PROTO", "https"]
    assert s["SECURE_HSTS_SECONDS"] == 3600  # owner decision 2026-12-17: start at 1 hour
    assert s["NUM_PROXIES"] == 1
    assert s["CORS_ALLOWED_ORIGINS"] == ["https://agape.example"]
    assert s["CONN_HEALTH_CHECKS"] is True


def test_railway_healthcheck_can_reach_the_app():
    # Railway probes over plain HTTP with Host: healthcheck.railway.app.
    s = settings_for(PROD)
    assert s["ALLOWED_HOSTS"] == ["api.agape.example", "healthcheck.railway.app"]
    assert s["SECURE_REDIRECT_EXEMPT"] == [r"^api/health/$"]


def test_rate_limits_are_shared_across_workers():
    # An in-memory cache gives every gunicorn worker its own count.
    assert settings_for(PROD)["CACHE"] == "django.core.cache.backends.db.DatabaseCache"


def test_postgres_bounds_every_query_and_lock_wait():
    # gthread's --timeout does not stop a slow request; the database does (critic round 3).
    assert settings_for(PROD)["DB_OPTIONS"] == "-c statement_timeout=30000 -c lock_timeout=10000"
    custom = {**PROD, "DB_STATEMENT_TIMEOUT_MS": "0", "DB_LOCK_TIMEOUT_MS": "2500"}
    assert settings_for(custom)["DB_OPTIONS"] == "-c statement_timeout=0 -c lock_timeout=2500"


def test_an_unreachable_database_fails_fast():
    # psycopg waits over two minutes by default, longer than any uptime check does.
    assert settings_for(PROD)["DB_CONNECT_TIMEOUT"] == 5
    custom = {**PROD, "DATABASE_URL": PROD["DATABASE_URL"] + "?connect_timeout=9"}
    assert int(settings_for(custom)["DB_CONNECT_TIMEOUT"]) == 9


def test_cache_holds_a_morning_of_sign_ins():
    # Django's default (300) culls a third of the rows when full, live lockouts
    # included: junk usernames could unlock an account (critic round 1, finding 2).
    assert settings_for(PROD)["CACHE_MAX_ENTRIES"] >= 100_000


def test_static_files_are_served_by_whitenoise():
    s = settings_for(PROD)
    assert s["STATICFILES"] == "whitenoise.storage.CompressedManifestStaticFilesStorage"
    assert s["MIDDLEWARE"][:2] == [
        "django.middleware.security.SecurityMiddleware",
        "whitenoise.middleware.WhiteNoiseMiddleware",
    ]
    assert s["STATIC_ROOT"] == str(BACKEND / "staticfiles")


def test_errors_reach_the_platform_log():
    # Django's default only prints 500 tracebacks with DEBUG on.
    assert "probe-traceback-reaches-the-log" in run(PROD).stderr


@pytest.mark.parametrize("level", ["info", " Warning ", ""])
def test_log_level_is_case_insensitive(level):
    # "info" used to crash the app at start (critic round 2, finding 3).
    res = run({**PROD, "LOG_LEVEL": level})
    assert res.returncode == 0, res.stderr


def test_bad_host_scans_do_not_flood_the_log():
    assert "probe-bad-host-is-quiet" not in run(PROD).stderr


@pytest.mark.parametrize("value,expected", [("31536000", 31536000), ("0", 0), ("", 3600), ("  ", 3600)])
def test_hsts_comes_from_the_environment(value, expected):
    assert settings_for({**PROD, "SECURE_HSTS_SECONDS": value})["SECURE_HSTS_SECONDS"] == expected


@pytest.mark.parametrize("value", ["-5", "1.5", "1e9", "\u0663"])  # last: Arabic-Indic three
def test_hsts_must_be_a_whole_number(value):
    res = run({**PROD, "SECURE_HSTS_SECONDS": value})
    assert res.returncode != 0 and "SECURE_HSTS_SECONDS must be a whole number" in res.stderr


def test_unset_debug_means_production():
    # A forgotten DEBUG variable must not leave debug pages on.
    env = {k: v for k, v in PROD.items()}
    assert settings_for(env)["DEBUG"] is False
    res = run({})
    assert res.returncode != 0 and "SECRET_KEY must be set when DEBUG is off" in res.stderr


@pytest.mark.parametrize("missing", sorted(PROD))
def test_each_production_variable_is_required(missing):
    env = {k: v for k, v in PROD.items() if k != missing}
    res = run(env)
    assert res.returncode != 0
    assert f"{missing} must be set when DEBUG is off" in res.stderr


@pytest.mark.parametrize("value", ["   ", ""])
def test_blank_production_variable_counts_as_missing(value):
    res = run({**PROD, "SECRET_KEY": value})
    assert res.returncode != 0 and "SECRET_KEY must be set" in res.stderr


@pytest.mark.parametrize("key", [
    "short-key",
    "a" * 60,  # long but not varied
    # The key this file used to fall back to: public in git history.
    "django-insecure-u*9&ly_m88@d=7nael*)p6s@%kz__0ttlr+da724@-%)l^cq^4",
    "django-insecure-local-development-only-never-in-production",
])
def test_weak_secret_key_is_refused(key):
    res = run({**PROD, "SECRET_KEY": key})
    assert res.returncode != 0 and "SECRET_KEY is too weak" in res.stderr


@pytest.mark.parametrize("name", ["ALLOWED_HOSTS", "CORS_ALLOWED_ORIGINS"])
@pytest.mark.parametrize("value", [",", " , ", "*", "api.agape.example,*"])
def test_production_lists_must_name_real_values(name, value):
    # "," used to start with an empty list: only Railway's healthcheck host allowed,
    # so the deploy went live and refused every real request (critic round 1, finding 3).
    res = run({**PROD, name: value})
    assert res.returncode != 0 and f"{name} must list real values" in res.stderr


@pytest.mark.parametrize("value", ["one", "-1", "1.5", "\u0663"])
def test_num_proxies_must_be_a_whole_number(value):
    res = run({**PROD, "NUM_PROXIES": value})
    assert res.returncode != 0 and "NUM_PROXIES must be a whole number" in res.stderr


def test_debug_mode_needs_nothing():
    s = settings_for({"DEBUG": "True"})
    assert s["DEBUG"] is True and s["SECURE_SSL_REDIRECT"] is False
    assert s["ALLOWED_HOSTS"] == ["localhost", "127.0.0.1"]


def test_deploy_check_passes_with_production_settings():
    res = run(PROD, args=["manage.py", "check", "--deploy", "--fail-level", "WARNING"])
    assert res.returncode == 0, res.stdout + res.stderr
    assert "no issues" in res.stdout


def test_check_deploy_script_passes():
    # The exact command CI and the verify skill run.
    res = subprocess.run(["sh", "bin/check-deploy"], cwd=BACKEND, capture_output=True, text=True,
                         env={"PATH": os.environ.get("PATH", ""), "PYTHON": sys.executable}, timeout=60)
    assert res.returncode == 0, res.stdout + res.stderr
