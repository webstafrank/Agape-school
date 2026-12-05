"""Seed the expense categories the school starts with (owner decision, 2026-12-04).

Categories only, never demo expenses. Reversible: going back removes the seeded categories
that no expense uses (a used one is PROTECTed and stays; 0005's reverse then drops the table).
Running it on a database that already has one of these names (any case) leaves that row alone.
"""
from django.db import migrations

SEED = ("Salaries", "Food", "Maintenance", "Utilities", "Transport", "Supplies")


def seed(apps, schema_editor):
    ExpenseCategory = apps.get_model("finance", "ExpenseCategory")
    for name in SEED:
        if not ExpenseCategory.objects.filter(name__iexact=name).exists():
            ExpenseCategory.objects.create(name=name)


def unseed(apps, schema_editor):
    ExpenseCategory = apps.get_model("finance", "ExpenseCategory")
    ExpenseCategory.objects.filter(name__in=SEED, expenses__isnull=True).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("finance", "0005_expenses"),
    ]

    operations = [
        migrations.RunPython(seed, unseed),
    ]
