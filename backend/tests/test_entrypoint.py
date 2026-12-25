"""backend/docker-entrypoint.sh: nothing is served until migrate and the finance gate pass.

The real commands are replaced by stubs on PATH that log their arguments, so this
checks the script's order and its stop-on-failure behaviour, not Django itself
(the image job in CI runs the real thing: .github/workflows/ci.yml).
"""
import os
import subprocess
from pathlib import Path

import pytest

ENTRYPOINT = Path(__file__).resolve().parent.parent / "docker-entrypoint.sh"


def start(tmp_path, fail_on: str = "", **env):
    log = tmp_path / "calls.log"
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    for name in ("python", "gunicorn"):
        stub = bin_dir / name
        stub.write_text(
            "#!/bin/sh\n"
            f'echo "{name} $* [statement_timeout=${{DB_STATEMENT_TIMEOUT_MS:-default}}]" >> "{log}"\n'
            f'case "$*" in *"{fail_on or "@never@"}"*) exit 1;; esac\n'
        )
        stub.chmod(0o755)
    res = subprocess.run(["sh", str(ENTRYPOINT)], capture_output=True, text=True, timeout=30,
                         env={"PATH": f"{bin_dir}:{os.environ['PATH']}", **env})
    calls = log.read_text().splitlines() if log.exists() else []
    return res.returncode, calls


def test_migrates_then_checks_finance_then_serves(tmp_path):
    code, calls = start(tmp_path, PORT="9001")
    assert code == 0
    # migrate alone runs with no statement limit (a data migration may run long).
    assert calls[0] == "python manage.py migrate --noinput [statement_timeout=0]"
    assert calls[1] == "python manage.py fee_records_report --check [statement_timeout=default]"
    assert calls[2].endswith("[statement_timeout=default]")
    assert calls[2].startswith("gunicorn config.wsgi:application --bind 0.0.0.0:9001 --workers 3")
    # Threads: a ~1s password hash must not block every other request.
    assert "--worker-class gthread --threads 4" in calls[2]
    assert "--keep-alive 75" in calls[2]
    assert len(calls) == 3


@pytest.mark.parametrize("failing", ["migrate", "fee_records_report"])
def test_a_failed_start_step_never_serves(tmp_path, failing):
    code, calls = start(tmp_path, fail_on=failing)
    assert code != 0
    assert not any(c.startswith("gunicorn") for c in calls)


def test_replicas_can_skip_migrations(tmp_path):
    code, calls = start(tmp_path, RUN_MIGRATIONS="0", WEB_CONCURRENCY="2", WEB_THREADS="8")
    assert code == 0 and len(calls) == 1
    assert "--bind 0.0.0.0:8000 --workers 2" in calls[0] and "--threads 8" in calls[0]
