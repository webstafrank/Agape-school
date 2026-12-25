"""Portal admins must not be able to become the bursar or a superuser (account_rules.py).

Setting an account's password means being able to sign in as it, so these are finance
access tests as much as user-management ones.
"""
import pytest
from django.contrib.admin.models import LogEntry
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

User = get_user_model()
USERS = "/api/admin/users/"
PW = "pw-not-real-123"


@pytest.fixture
def who(db):
    mk = User.objects.create_user
    return {
        "super": User.objects.create_superuser(username="SUPER-1", password=PW),
        "super2": User.objects.create_superuser(username="SUPER-2", password=PW),
        # A superuser keeps its protection whatever portal role it carries.
        "super_staff": User.objects.create_superuser(username="SUPER-3", password=PW, role="staff"),
        "admin": mk(username="ADMIN-1", password=PW, role="admin"),
        "admin2": mk(username="ADMIN-2", password=PW, role="admin"),
        "bursar": mk(username="BURSAR-1", password=PW, role="bursar"),
        "staff": mk(username="STAFF-1", password=PW, role="staff"),
        # Trusted with some Django admin work (gallery, news), not a superuser.
        "django_staff": mk(username="STAFF-2", password=PW, role="staff", is_staff=True),
        "student": mk(username="STU-1", password=PW, role="student"),
    }


def signed_in(username):
    """A real sign-in, not force_authenticate: the whole path an attacker would use."""
    c = APIClient()
    res = c.post("/api/auth/token/", {"username": username, "password": PW}, format="json")
    assert res.status_code == 200
    c.credentials(HTTP_AUTHORIZATION=f"Bearer {res.json()['access']}")
    return c


def reset(c, user):
    return c.post(f"{USERS}{user.pk}/reset-password/")


@pytest.mark.parametrize("target", ["bursar", "super", "super_staff", "django_staff"])
def test_admin_cannot_reset_a_bursar_or_superuser_password(who, target):
    res = reset(signed_in("ADMIN-1"), who[target])
    assert res.status_code == 403 and "password" not in res.json() and "superuser" in res.json()["detail"]
    who[target].refresh_from_db()
    assert who[target].check_password(PW)  # untouched, not merely hidden


@pytest.mark.parametrize("target", ["student", "staff", "admin2"])
def test_admin_still_resets_everyone_else(who, target):
    res = reset(signed_in("ADMIN-1"), who[target])
    assert res.status_code == 200
    who[target].refresh_from_db()
    assert who[target].check_password(res.json()["password"])


def test_admin_cannot_create_a_bursar(who):
    res = signed_in("ADMIN-1").post(USERS, {"username": "BURSAR-2", "role": "bursar"}, format="json")
    assert res.status_code == 400 and "superuser" in res.json()["role"][0]
    assert not User.objects.filter(username="BURSAR-2").exists()


@pytest.mark.parametrize("target", ["student", "staff", "admin2"])
def test_admin_cannot_turn_an_account_into_a_bursar_or_superuser(who, target):
    signed_in("ADMIN-1").patch(f"{USERS}{who[target].pk}/",
                               {"role": "bursar", "is_superuser": True, "is_staff": True}, format="json")
    before = who[target].role
    who[target].refresh_from_db()
    assert (who[target].role, who[target].is_superuser, who[target].is_staff) == (before, False, False)


def test_created_accounts_never_get_django_privileges(who):
    res = signed_in("ADMIN-1").post(USERS, {"username": "ADMIN-3", "role": "admin", "is_superuser": True,
                                            "is_staff": True}, format="json")
    assert res.status_code == 201
    new = User.objects.get(username="ADMIN-3")
    assert not new.is_superuser and not new.is_staff


@pytest.mark.parametrize("method", ["patch", "put"])
@pytest.mark.parametrize("target", ["super", "super_staff", "django_staff"])
def test_admin_cannot_edit_or_deactivate_a_superuser(who, target, method):
    res = getattr(signed_in("ADMIN-1"), method)(f"{USERS}{who[target].pk}/",
                                                {"is_active": False, "email": "x@example.invalid"}, format="json")
    assert res.status_code == 403
    who[target].refresh_from_db()
    assert who[target].is_active and who[target].email == ""


def test_admin_can_still_deactivate_a_bursar(who):
    c = signed_in("ADMIN-1")
    assert c.patch(f"{USERS}{who['bursar'].pk}/", {"is_active": False}, format="json").status_code == 200
    assert APIClient().post("/api/auth/token/", {"username": "BURSAR-1", "password": PW}, format="json").status_code == 401


def test_superuser_manages_bursars_and_other_superusers(who):
    c = signed_in("SUPER-1")
    assert reset(c, who["bursar"]).status_code == 200
    assert reset(c, who["super2"]).status_code == 200
    assert c.post(USERS, {"username": "BURSAR-2", "role": "bursar"}, format="json").status_code == 201
    assert c.patch(f"{USERS}{who['super2'].pk}/", {"is_active": False}, format="json").status_code == 200


def test_the_list_says_what_the_viewer_may_do(who):
    def flags(username):
        return {u["username"]: (u["can_edit"], u["can_reset_password"]) for u in signed_in(username).get(USERS).json()}

    assert flags("ADMIN-1") == {
        "SUPER-1": (False, False), "SUPER-2": (False, False), "SUPER-3": (False, False), "STAFF-2": (False, False),
        "BURSAR-1": (True, False),
        "ADMIN-1": (True, True), "ADMIN-2": (True, True), "STAFF-1": (True, True), "STU-1": (True, True),
    }
    assert set(flags("SUPER-1").values()) == {(True, True)}


@pytest.mark.parametrize("username, expected", [("SUPER-1", True), ("ADMIN-1", False), ("STU-1", False)])
def test_me_says_whether_you_are_a_superuser(who, username, expected):
    assert signed_in(username).get("/api/auth/me/").json()["is_superuser"] is expected


def test_every_account_change_is_recorded_without_the_password(who):
    c = signed_in("ADMIN-1")
    password = reset(c, who["student"]).json()["password"]
    url = f"{USERS}{who['student'].pk}/"
    c.patch(url, {"is_active": False, "email": "secret@example.invalid", "guardian_name": "Secret"}, format="json")
    c.patch(url, {"is_active": True}, format="json")
    c.patch(url, {"first_name": "Testa"}, format="json")
    c.patch(url, {"first_name": "Testa"}, format="json")  # nothing changed: nothing recorded
    new = c.post(USERS, {"username": "STU-2", "role": "student"}, format="json").json()

    log = list(LogEntry.objects.order_by("pk").values_list("user__username", "object_id", "change_message"))
    pk = str(who["student"].pk)
    assert log == [
        ("ADMIN-1", pk, "Password reset in the admin portal."),
        ("ADMIN-1", pk, "In the admin portal: deactivated; changed email, guardian_name."),
        ("ADMIN-1", pk, "In the admin portal: reactivated."),
        ("ADMIN-1", pk, "In the admin portal: changed first_name."),
        ("ADMIN-1", str(new["id"]), "Created in the admin portal as Student."),
    ]
    assert not any(s in m for _, _, m in log for s in (password, new["password"], "ecret"))
    assert [e.is_addition() for e in LogEntry.objects.order_by("pk")] == [False] * 4 + [True]


def test_an_edit_never_restores_a_password_changed_meanwhile(who, monkeypatch):
    # The superuser rotates the bursar's password while an admin's edit is between read and save.
    from adminapi.serializers import AdminUserSerializer

    real = AdminUserSerializer.update

    def update(self, user, validated_data):
        fresh = User.objects.get(pk=user.pk)
        fresh.set_password("rotated-not-real-9")
        fresh.save(update_fields=["password"])
        return real(self, user, validated_data)

    monkeypatch.setattr(AdminUserSerializer, "update", update)
    res = signed_in("ADMIN-1").patch(f"{USERS}{who['bursar'].pk}/", {"first_name": "Ann"}, format="json")
    assert res.status_code == 200 and res.json()["first_name"] == "Ann"
    who["bursar"].refresh_from_db()
    assert who["bursar"].first_name == "Ann" and who["bursar"].check_password("rotated-not-real-9")


def test_a_reset_that_cannot_be_recorded_does_not_happen(who, monkeypatch):
    def broken(*args, **kwargs):
        raise RuntimeError("log unavailable")

    c = signed_in("ADMIN-1")
    c.raise_request_exception = False
    monkeypatch.setattr("adminapi.account_rules.record", broken)
    assert reset(c, who["student"]).status_code == 500
    who["student"].refresh_from_db()
    assert who["student"].check_password(PW)


def test_only_a_superuser_switches_a_bursar_back_on(who):
    url = f"{USERS}{who['bursar'].pk}/"
    admin = signed_in("ADMIN-1")
    assert admin.patch(url, {"is_active": False}, format="json").status_code == 200
    res = admin.patch(url, {"is_active": True}, format="json")
    assert res.status_code == 400 and "superuser" in res.json()["is_active"][0]
    # Editing other details of the switched-off account still works (the form sends is_active: false).
    assert admin.patch(url, {"is_active": False, "first_name": "Ann"}, format="json").status_code == 200
    assert signed_in("SUPER-1").patch(url, {"is_active": True}, format="json").status_code == 200


def test_an_admin_with_django_access_still_manages_their_own_details(who):
    who["admin"].is_staff = True
    who["admin"].save()
    res = signed_in("ADMIN-1").patch(f"{USERS}{who['admin'].pk}/", {"first_name": "Ann"}, format="json")
    assert res.status_code == 200


def test_refused_actions_leave_no_record(who):
    c = signed_in("ADMIN-1")
    reset(c, who["bursar"])
    c.patch(f"{USERS}{who['super'].pk}/", {"is_active": False}, format="json")
    assert not LogEntry.objects.exists()
