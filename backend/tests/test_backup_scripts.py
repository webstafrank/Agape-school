"""bin/backup-db and bin/test-restore must never report success for a bad backup.

The PostgreSQL tools and gpg are stand-ins on PATH, so this needs no server and each failure can
be forced. The real tools were rehearsed end to end when the scripts were written.
"""
import os
import subprocess
from pathlib import Path

import pytest

BIN = Path(__file__).resolve().parent.parent / "bin"
LOCAL = "postgres://u:p@localhost:5432"
STUBS = {
    "pg_dump": "echo DUMP",
    "psql": "echo 'accounts_user|3'",
    "gpg": 'out=; dec=; while [ $# -gt 0 ]; do case $1 in --output) out=$2; shift;; --decrypt) dec=$2; shift;; esac; shift; done\n'
           'if [ -n "$dec" ]; then cat "$dec"; else cat > "$out"; fi',
    # Like the real one: --list reads only the start of the file, then quits.
    "pg_restore": 'case "$*" in *--list*) head -c 100 > /dev/null;; *) cat > /dev/null;; esac',
    "createdb": "echo created >> $CALLS",
    "dropdb": "echo dropped >> $CALLS",
    "python-stub": "exit 0",
}


@pytest.fixture
def run(tmp_path):
    tools = tmp_path / "tools"
    tools.mkdir()
    out = tmp_path / "out"
    out.mkdir()

    def _run(script, *args, broken=None, **env):
        for name, body in {**STUBS, **(broken or {})}.items():
            (tools / name).write_text(f"#!/bin/sh\n{body}\n")
            (tools / name).chmod(0o755)
        return subprocess.run(
            ["bash", str(BIN / script), *map(str, args)], capture_output=True, text=True, timeout=30, stdin=subprocess.DEVNULL,
            env={"PATH": f"{tools}:{os.environ['PATH']}", "HOME": str(out), "CALLS": str(tmp_path / "calls"),
                 "PYTHON": "python-stub", **env},
        )

    _run.out, _run.calls = out, tmp_path / "calls"
    return _run


@pytest.fixture
def backup(run):
    res = run("backup-db", PROD_DB="postgres://u:p@db.invalid/agape")
    assert res.returncode == 0, res.stderr
    (path,) = run.out.glob("*.gpg")
    assert f"BACKUP SAVED: {path}" in res.stdout
    assert path.with_name(path.name + ".counts").read_text() == "accounts_user|3\n"
    assert path.stat().st_mode & 0o077 == 0  # nobody else on the computer can read it
    return path


@pytest.mark.parametrize("broken", [
    {"pg_dump": "echo half; exit 1"},
    {"gpg": "cat > /dev/null; exit 2"},
    {"psql": "exit 2"},
    {"psql": "true"},                       # empty counts
    {"psql": "echo 'accounts_user|0'"},     # an empty database
    {"pg_restore": "cat > /dev/null; exit 1"},  # the file does not open
])
def test_a_failed_backup_leaves_nothing_and_says_so(run, broken):
    res = run("backup-db", broken=broken, PROD_DB="postgres://u:p@db.invalid/agape")
    assert res.returncode != 0
    assert "BACKUP SAVED" not in res.stdout and "FAILED" in res.stderr
    assert list(run.out.iterdir()) == []


def test_a_large_database_can_be_backed_up_and_restored(run):
    # Bigger than a pipe holds: the check once stopped reading early and deleted every good backup.
    big = {"pg_dump": "head -c 5000000 /dev/zero"}
    res = run("backup-db", broken=big, PROD_DB="postgres://u:p@db.invalid/agape")
    assert res.returncode == 0, res.stderr
    (path,) = run.out.glob("*.gpg")
    assert path.stat().st_size == 5_000_000
    assert run("test-restore", path, LOCAL).returncode == 0


@pytest.mark.parametrize("address", ["umask 077", "api.example.com"])
def test_backup_refuses_something_that_is_not_an_address(run, address):
    res = run("backup-db", PROD_DB=address)
    assert res.returncode != 0 and "not a database address" in res.stderr


def test_restore_is_proven_and_cleans_up(run, backup):
    res = run("test-restore", backup, LOCAL)
    assert res.returncode == 0, res.stderr
    assert "RESTORE PROVEN" in res.stdout
    assert run.calls.read_text() == "created\ndropped\n"


@pytest.mark.parametrize("broken", [
    {"pg_restore": "cat > /dev/null; exit 1"},
    {"gpg": "exit 2"},
    {"psql": "true"},                       # nothing restored: this once printed "SAME ROWS"
    {"psql": "echo 'accounts_user|2'"},     # a row lost
    {"python-stub": "exit 1"},
])
def test_a_bad_restore_is_never_called_proven(run, backup, broken):
    res = run("test-restore", backup, LOCAL, broken=broken)
    assert res.returncode != 0
    assert "RESTORE PROVEN" not in res.stdout and "do not rely on this backup" in res.stderr
    assert run.calls.read_text() == "created\ndropped\n"


def test_restore_never_drops_a_database_it_did_not_make(run, backup):
    res = run("test-restore", backup, LOCAL, broken={"createdb": "exit 1"})
    assert res.returncode != 0 and not run.calls.exists()


@pytest.mark.parametrize("server", [
    "postgres://u:p@db.railway.internal:5432", "postgres://u:p@localhost.evil.invalid", "postgres://u:p@localhost:5432/agape",
    "postgres://localhost@prod.invalid", "postgres://u:p@localhost?host=prod.invalid", "",
])
def test_restore_only_ever_writes_to_this_computer(run, backup, server):
    res = run("test-restore", backup, server)
    assert res.returncode == 2 and not run.calls.exists()


def test_restore_needs_the_counts_file(run, backup):
    backup.with_name(backup.name + ".counts").write_text("")
    assert run("test-restore", backup, LOCAL).returncode == 2
