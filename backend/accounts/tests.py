import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APIClient

User = get_user_model()


@pytest.fixture
def api():
    return APIClient()


@pytest.fixture(autouse=True)
def clear_throttle_cache():
    # Login throttle counts live in the cache; isolate each test.
    from django.core.cache import cache

    cache.clear()
    yield
    cache.clear()


def test_user_defaults_to_student_role(db):
    user = User.objects.create_user(username="pupil", password="pw-not-real-123")
    assert user.role == User.Role.STUDENT
    assert user.is_student and not user.is_admin_role


def test_role_choices_enforced(db):
    staff = User.objects.create_user(
        username="teacher", password="pw-not-real-123", role=User.Role.STAFF
    )
    assert staff.is_staff_member


# ---- JWT auth ----

def test_login_returns_tokens_and_role(api, db):
    User.objects.create_user(
        username="alice", password="pw-not-real-123", role=User.Role.STAFF
    )
    resp = api.post(
        reverse("token_obtain_pair"),
        {"username": "alice", "password": "pw-not-real-123"},
        format="json",
    )
    assert resp.status_code == 200
    assert "access" in resp.data and "refresh" in resp.data
    assert resp.data["role"] == "staff"


def test_login_with_bad_password_is_rejected(api, db):
    User.objects.create_user(username="bob", password="pw-not-real-123")
    resp = api.post(
        reverse("token_obtain_pair"),
        {"username": "bob", "password": "wrong-password"},
        format="json",
    )
    assert resp.status_code == 401


def test_me_requires_authentication(api, db):
    # Forbidden path: no token -> 401.
    resp = api.get(reverse("me"))
    assert resp.status_code == 401


def test_me_returns_own_profile_when_authenticated(api, db):
    User.objects.create_user(
        username="carol", password="pw-not-real-123", role=User.Role.ADMIN
    )
    token = api.post(
        reverse("token_obtain_pair"),
        {"username": "carol", "password": "pw-not-real-123"},
        format="json",
    ).data["access"]
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    resp = api.get(reverse("me"))
    assert resp.status_code == 200
    assert resp.data["username"] == "carol"
    assert resp.data["role"] == "admin"


# ---- Portal sign-in support ----

def test_createsuperuser_gets_admin_role(db):
    boss = User.objects.create_superuser("boss", "boss@example.com", "pw-not-real-123")
    assert boss.role == User.Role.ADMIN


def test_superuser_role_can_still_be_set_explicitly(db):
    u = User.objects.create_superuser("tech", "t@example.com", "pw-not-real-123", role=User.Role.STAFF)
    assert u.role == User.Role.STAFF


def test_me_includes_names_for_the_portal_greeting(api, db):
    user = User.objects.create_user(username="ADM001", password="pw-not-real-123", first_name="Testa", last_name="Pupil")
    api.force_authenticate(user)
    data = api.get(reverse("me")).json()
    assert data["first_name"] == "Testa" and data["last_name"] == "Pupil"


# Sign-in limits (accounts/throttles.py): strict per account, loose per IP.
# Defaults: login_account 5/minute, login (per IP) 60/minute.

def _login(api, username, password="wrong", ip="203.0.113.7"):
    return api.post(reverse("token_obtain_pair"), {"username": username, "password": password},
                    format="json", REMOTE_ADDR=ip).status_code


def test_one_account_is_locked_after_five_attempts(api, db):
    User.objects.create_user(username="dave", password="pw-not-real-123")
    assert [_login(api, "dave") for _ in range(6)] == [401] * 5 + [429]
    # Even the right password is refused until the window passes.
    assert _login(api, "dave", "pw-not-real-123") == 429


def test_account_limit_follows_the_account_across_ips(api, db):
    # Guesses spread over many addresses still count against the one account.
    User.objects.create_user(username="dave", password="pw-not-real-123")
    codes = [_login(api, "dave", ip=f"198.51.100.{n}") for n in range(6)]
    assert codes == [401] * 5 + [429]


def test_account_limit_ignores_case_and_spacing_variants(api, db):
    User.objects.create_user(username="dave", password="pw-not-real-123")
    for variant in ["dave", "DAVE", " Dave ", "ｄａｖｅ", "dAvE"]:  # last one is fullwidth
        _login(api, variant)
    assert _login(api, "dave", "pw-not-real-123") == 429


def test_a_locked_account_does_not_block_others_on_the_same_ip(api, db):
    User.objects.create_user(username="dave", password="pw-not-real-123")
    User.objects.create_user(username="erin", password="pw-not-real-123")
    for _ in range(6):
        _login(api, "dave")
    assert _login(api, "erin", "pw-not-real-123") == 200


def test_a_computer_lab_signs_in_together(api, db):
    # A class of 40 behind one school IP, everyone at the start of the lesson.
    # The old per-IP limit (10/minute) refused 30 of them.
    for n in range(40):
        User.objects.create_user(username=f"LAB{n:03}", password="pw-not-real-123")
    codes = [_login(api, f"LAB{n:03}", "pw-not-real-123") for n in range(40)]
    assert codes == [200] * 40


def test_ip_limit_still_stops_spraying_many_accounts(api, db):
    # One machine trying one password across many usernames hits the IP limit.
    codes = [_login(api, f"nobody{n}") for n in range(61)]
    assert codes[:60] == [401] * 60
    assert codes[60] == 429


def test_a_number_username_counts_against_the_same_account(api, db):
    # DRF's CharField turns a JSON number into text, so {"username": 2024001} signs in
    # as "2024001". The account limit must see it too (critic round 1, finding 1).
    User.objects.create_user(username="2024001", password="pw-not-real-123")
    url = reverse("token_obtain_pair")
    codes = [api.post(url, {"username": 2024001, "password": "wrong"}, format="json").status_code
             for _ in range(5)]
    assert codes == [401] * 5
    assert _login(api, "2024001", "pw-not-real-123") == 429


@pytest.mark.parametrize("username", [True, None, ["dave"], {"u": "dave"}])
def test_non_text_usernames_are_refused_without_a_key(api, db, username):
    from accounts.throttles import account_key

    assert account_key(username) is None  # the serializer rejects these with 400 anyway


def test_login_without_a_username_is_still_ip_limited(api, db):
    url = reverse("token_obtain_pair")
    codes = [api.post(url, {"password": "x"}, format="json", REMOTE_ADDR="203.0.113.9").status_code
             for _ in range(61)]
    assert codes[:60] == [400] * 60 and codes[60] == 429


# ---- Django admin: create users and manage passwords ----

def test_admin_creates_user_with_role_and_password_that_can_sign_in(api, client, db):
    boss = User.objects.create_superuser("boss", "boss@example.com", "Boss-pw-not-real-1")
    client.force_login(boss)

    resp = client.post(reverse("admin:accounts_user_add"), {
        "username": "TEST-STAFF-09", "usable_password": "true",
        "password1": "Staff-pw-not-real-2", "password2": "Staff-pw-not-real-2",
        "role": "staff", "first_name": "Tutor", "last_name": "Example", "_save": "Save",
    })
    assert resp.status_code == 302
    user = User.objects.get(username="TEST-STAFF-09")
    assert user.role == User.Role.STAFF

    login = api.post(reverse("token_obtain_pair"),
                     {"username": "TEST-STAFF-09", "password": "Staff-pw-not-real-2"}, format="json")
    assert login.status_code == 200 and login.data["role"] == "staff"

    # Password reset from the admin's "Reset password" page replaces the old one.
    resp = client.post(reverse("admin:auth_user_password_change", args=[user.pk]), {
        "usable_password": "true", "password1": "New-pw-not-real-3", "password2": "New-pw-not-real-3",
    })
    assert resp.status_code == 302
    old = api.post(reverse("token_obtain_pair"),
                   {"username": "TEST-STAFF-09", "password": "Staff-pw-not-real-2"}, format="json")
    assert old.status_code == 401
    new = api.post(reverse("token_obtain_pair"),
                   {"username": "TEST-STAFF-09", "password": "New-pw-not-real-3"}, format="json")
    assert new.status_code == 200


# ---- Django admin sign-in shares the API's limits (accounts/throttles.py throttled_login) ----
# Without this, /admin/login/ was an unlimited side door for guessing admin passwords.

def _admin_login(client, username, password="wrong", ip="203.0.113.7"):
    return client.post("/admin/login/", {"username": username, "password": password},
                       REMOTE_ADDR=ip).status_code


def test_admin_login_has_the_per_account_limit(client, db):
    User.objects.create_superuser(username="boss", password="pw-not-real-123")
    codes = [_admin_login(client, "boss", ip=f"198.51.100.{n}") for n in range(6)]
    assert codes == [200] * 5 + [429]  # 200 = form shown again with an error
    assert _admin_login(client, "boss", "pw-not-real-123") == 429


def test_api_and_admin_attempts_share_one_account_budget(api, client, db):
    User.objects.create_superuser(username="boss", password="pw-not-real-123")
    for _ in range(5):
        _login(api, "boss")
    assert _admin_login(client, "boss", "pw-not-real-123") == 429


def test_admin_login_still_works_and_its_page_is_not_limited(client, db):
    User.objects.create_superuser(username="boss", password="pw-not-real-123")
    for _ in range(10):
        assert client.get("/admin/login/").status_code == 200
    assert _admin_login(client, "boss", "pw-not-real-123") == 302  # signed in, redirected


def test_admin_login_has_the_per_ip_limit(client, db):
    codes = [_admin_login(client, f"nobody{n}") for n in range(61)]
    assert codes[:60] == [200] * 60 and codes[60] == 429


def test_api_and_admin_attempts_share_one_ip_budget(api, client, db):
    # One budget per IP across both forms, not 60 + 60 (critic round 2, finding 1).
    for n in range(60):
        _login(api, f"nobody{n}")
    assert _admin_login(client, "someone-else") == 429


def test_showing_the_admin_login_page_never_uses_the_budget(client, db):
    User.objects.create_superuser(username="boss", password="pw-not-real-123")
    for _ in range(70):  # more than the per-IP limit
        client.get("/admin/login/", REMOTE_ADDR="203.0.113.7")
    assert _admin_login(client, "boss", "pw-not-real-123") == 302


def test_account_key_uses_full_case_folding():
    from accounts.throttles import account_key

    # casefold, not lower: "STRASSE" and "straße" are one name for the limit.
    assert account_key("STRASSE") == account_key("straße")


def test_a_decimal_number_username_counts_against_the_account(api, db):
    from accounts.throttles import account_key

    # DRF's CharField accepts floats too: 2024001.5 signs in as "2024001.5".
    assert account_key(2024001.5) == account_key("2024001.5")
