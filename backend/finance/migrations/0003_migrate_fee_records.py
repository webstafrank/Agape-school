"""Data migration: every school.FeeRecord -> a finance invoice (+ an opening-balance payment).

The rules and the reasons a record can be left behind are in finance/fee_records.py.
Records left behind stay as FeeRecord rows and are printed here; list them again any time
with `python manage.py fee_records_report` (and move them, once fixed, with `--migrate`).

Reversing: allowed only while it has migrated nothing. Once invoice and receipt numbers are
issued they belong to people (a parent may hold receipt RCT-2026-00001), later payments may
already be allocated against the migrated invoices, and deleting them would leave gaps in
the numbering. So with any MigratedFeeRecord present the reverse refuses, and the way back
is to void the migrated invoices and payments, which keeps the audit trail.
"""
import sys

from django.db import migrations

from finance.fee_records import migrate_fee_records


def forward(apps, schema_editor):
    migrate_fee_records(apps, stdout=sys.stdout if apps.get_model("school", "FeeRecord").objects.exists() else None)


def backward(apps, schema_editor):
    if apps.get_model("finance", "MigratedFeeRecord").objects.exists():
        raise RuntimeError(
            "finance.0003 migrated FeeRecords into invoices and receipts that may already be in parents' hands; "
            "it cannot be reversed. Void the migrated invoices and opening-balance payments instead."
        )


class Migration(migrations.Migration):

    dependencies = [
        ("finance", "0002_payments"),
        ("school", "0004_staff_profile_bursar"),
        ("accounts", "0004_bursar_role"),
    ]

    operations = [migrations.RunPython(forward, backward)]
