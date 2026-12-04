"""List the FeeRecords that have not moved into finance, and why; optionally move them.

    python manage.py fee_records_report            # report only (read-only)
    python manage.py fee_records_report --migrate  # migrate every record that can move now
    python manage.py fee_records_report --check    # exit 1 while any record is left behind

The finance.0003 data migration does the first run. Records it could not move (see the
reasons in finance/fee_records.py) stay as FeeRecord rows until fixed; this command is how
the bursar or a developer finds them and moves them afterwards. `--migrate` runs exactly
the code the data migration ran, against the current historical model state.
"""
import json

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.db.migrations.executor import MigrationExecutor

from finance.fee_records import migrate_fee_records, pending, unmigrated_report


def historical_apps():
    executor = MigrationExecutor(connection)
    if executor.migration_plan(executor.loader.graph.leaf_nodes()):
        raise CommandError("Unapplied migrations. Run `python manage.py migrate` first.")
    return executor.loader.project_state().apps


class Command(BaseCommand):
    help = "Report FeeRecords not yet migrated into finance invoices and payments (and optionally migrate them)."

    def add_arguments(self, parser):
        parser.add_argument("--migrate", action="store_true", help="Migrate every record that can move now.")
        parser.add_argument("--check", action="store_true", help="Exit with status 1 if any record is not migrated.")
        parser.add_argument("--json", dest="as_json", action="store_true", help="Print the unmigrated records as JSON.")

    def handle(self, *args, migrate=False, check=False, as_json=False, **options):
        apps = historical_apps()
        if migrate:
            with transaction.atomic():
                migrate_fee_records(apps, stdout=self.stdout)
        rows = unmigrated_report(apps)
        movable = sum(1 for _, reason in pending(apps) if reason is None)
        if as_json:
            self.stdout.write(_dumps(rows))
        elif not rows and not movable:
            self.stdout.write(self.style.SUCCESS("Every FeeRecord has been migrated into finance."))
        else:
            if movable:
                self.stdout.write(f"{movable} FeeRecord(s) can be migrated now: run with --migrate.")
            self.stdout.write(f"{len(rows)} FeeRecord(s) cannot be migrated yet:")
            for r in rows:
                self.stdout.write(f"  #{r['fee_record']} {r['username']} {r['term_label']} "
                                  f"due {r['amount_due']} paid {r['amount_paid']}: {r['reason_label']}")
        if check and (rows or movable):
            raise SystemExit(1)


def _dumps(rows) -> str:
    return json.dumps(rows, indent=2)
