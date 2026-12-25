"""Who may manage which account through the admin portal.

A portal admin runs the school but only READS finance (CLAUDE.md, docs/finance.md). Whoever
sets an account's password can sign in as it, so without these rules any admin could become
the bursar, or a superuser, with one password reset (audit 2026-12-25).

Owner decision 2026-12-25: only a superuser creates a bursar or resets a bursar's password.
Portal admins still edit a bursar's details and can deactivate one in an emergency; switching
that account back on is the superuser's call, since an older password may be known. Accounts
that can open Django admin (superusers, and anyone given `is_staff`) are managed by superusers
alone: whoever signs in as one may be able to set the bursar's password there.
"""
from django.contrib.admin.models import ADDITION, CHANGE, LogEntry
from django.contrib.auth import get_user_model

User = get_user_model()

BURSAR_ONLY_BY_SUPERUSER = "Only the superuser can create a bursar account."
SUPERUSER_ACCOUNT = "Only a superuser can change this account."
BURSAR_REACTIVATION = "Only the superuser can switch a bursar's account back on."
BURSAR_PASSWORD = "Only the superuser can reset a bursar's password."


def may_create(actor, role) -> bool:
    return actor.is_superuser or role != User.Role.BURSAR


def may_edit(actor, target) -> bool:
    return actor.is_superuser or actor.pk == target.pk or not (target.is_superuser or target.is_staff)


def may_reactivate(actor, target) -> bool:
    return actor.is_superuser or target.role != User.Role.BURSAR


def may_reset_password(actor, target) -> bool:
    return may_edit(actor, target) and (actor.is_superuser or target.role != User.Role.BURSAR)


def record(actor, target, *, created=False, message) -> None:
    """Who did what to which account, and when. Shown in Django admin under the user's History.
    Never put a password in `message`."""
    LogEntry.objects.log_actions(actor.pk, [target], ADDITION if created else CHANGE, message, single_object=True)
