"""Settings for the test suite (pytest.ini).

Tests run on the development branch of config/settings.py (DEBUG=True at import;
pytest-django still runs each test with DEBUG off). The production branch is
tested separately, in a fresh process per case: tests/test_production_settings.py.
"""
import os

os.environ.setdefault("DEBUG", "True")

from config.settings import *  # noqa: E402,F401,F403
from config.settings import STORAGES  # noqa: E402

# Tests run with DEBUG off but never run collectstatic, so the hashed-name
# storage would fail on every page that links a static file (Django admin).
STORAGES = {**STORAGES, "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"}}

# In memory: the autouse fixture in conftest.py clears the cache around every
# test, including tests that may not touch the database.
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
