"""Create the database cache table (settings.CACHES) as part of `migrate`.

DRF rate limits live in this cache. `createcachetable` is not a migration, so
without this every fresh environment would 500 on its first sign-in until
someone remembered to run it by hand. Idempotent: an existing table is kept.
"""
from django.core.management import call_command
from django.db import migrations


def create_cache_table(apps, schema_editor):
    # Named explicitly, so the table exists whatever CACHES says in this process.
    call_command("createcachetable", "django_cache", database=schema_editor.connection.alias, verbosity=0)


class Migration(migrations.Migration):
    dependencies = []
    operations = [migrations.RunPython(create_cache_table, migrations.RunPython.noop)]
