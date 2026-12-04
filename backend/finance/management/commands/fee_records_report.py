"""Where every FeeRecord stands in the move into finance; optionally move what can move now.

    python manage.py fee_records_report            # report only (read-only)
    python manage.py fee_records_report --migrate  # move everything that can move now
    python manage.py fee_records_report --check    # DEPLOY GATE: exit 1 while anything blocks
    python manage.py fee_records_report --json     # the full report as JSON

The finance.0003 data migration does the first run. The report lists, and keeps listing:
records that moved nothing (not a student, negative amounts), records awaiting a class
(amount paid already held as credit, amount due not billed), records where the finance
invoice was kept as the bill, and overpaid records whose excess became credit. `--check`
fails on records left behind with money on them, on any awaiting record with an unpaid
amount due, and on records that could move but have not. Rules: finance/fee_records.py.
"""
import json

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.db.migrations.executor import MigrationExecutor

from finance.fee_records import migrate_fee_records, report, write_report


def historical_apps():
    executor = MigrationExecutor(connection)
    if executor.migration_plan(executor.loader.graph.leaf_nodes()):
        raise CommandError("Unapplied migrations. Run `python manage.py migrate` first.")
    return executor.loader.project_state().apps


class Command(BaseCommand):
    help = "Report where FeeRecords stand in the move into finance (and optionally move them)."

    def add_arguments(self, parser):
        parser.add_argument("--migrate", action="store_true", help="Move every record that can move now.")
        parser.add_argument("--check", action="store_true",
                            help="Deploy gate: exit 1 while any record blocks (see the module docstring).")
        parser.add_argument("--json", dest="as_json", action="store_true", help="Print the report as JSON.")

    def handle(self, *args, migrate=False, check=False, as_json=False, **options):
        apps = historical_apps()
        if migrate:
            with transaction.atomic():
                result = migrate_fee_records(apps)
        else:
            result = report(apps)
        if as_json:
            self.stdout.write(json.dumps(result, indent=2))
        else:
            write_report(result, self.stdout)
            if not result["blocking"]:
                self.stdout.write(self.style.SUCCESS("Nothing blocks: every FeeRecord's money is in finance."))
        if check and result["blocking"]:
            raise SystemExit(1)
