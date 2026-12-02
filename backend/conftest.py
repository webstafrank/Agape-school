import pytest


@pytest.fixture(autouse=True)
def fast_password_hashing(settings):
    # Real hashers are deliberately slow; tests don't need that (test-only).
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture(autouse=True)
def isolated_cache():
    # DRF throttle counts live in the cache and are keyed by user id, which the
    # test database reuses after each rollback. Without this, one test's requests
    # use up a later test's rate limit and it fails with 429 depending on order.
    from django.core.cache import cache

    cache.clear()
    yield
    cache.clear()
