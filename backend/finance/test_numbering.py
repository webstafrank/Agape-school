"""Gapless document numbers: DocumentSequence.next_number."""
import threading

import pytest
from django.db import connection, connections, transaction

from .models import DocumentSequence, Invoice


@pytest.mark.django_db
def test_numbers_count_up_per_prefix_and_restart_each_year():
    with transaction.atomic():
        got = [DocumentSequence.next_number("INV", 2027) for _ in range(3)]
        got.append(DocumentSequence.next_number("RCT", 2027))
        got.append(DocumentSequence.next_number("INV", 2028))
        got.append(DocumentSequence.next_number("INV", 2027))
    assert got == ["INV-2027-00001", "INV-2027-00002", "INV-2027-00003", "RCT-2027-00001",
                   "INV-2028-00001", "INV-2027-00004"]
    assert DocumentSequence.objects.get(prefix="INV", year=2027).last_value == 4


@pytest.mark.django_db
def test_a_rolled_back_allocation_gives_its_number_back():
    with transaction.atomic():
        assert DocumentSequence.next_number("INV", 2027) == "INV-2027-00001"
    with pytest.raises(ZeroDivisionError):
        with transaction.atomic():
            assert DocumentSequence.next_number("INV", 2027) == "INV-2027-00002"
            1 / 0  # the document insert fails after the number was allocated
    with transaction.atomic():
        assert DocumentSequence.next_number("INV", 2027) == "INV-2027-00002"


@pytest.mark.django_db(transaction=True)
def test_allocating_outside_a_transaction_is_refused():
    # Autocommit would commit the increment on its own, so a failed insert would burn the number.
    with pytest.raises(RuntimeError, match="inside the transaction"):
        DocumentSequence.next_number("INV", 2027)
    assert not DocumentSequence.objects.exists()


def test_format_pads_to_five_digits():
    assert DocumentSequence.format("INV", 2027, 42) == "INV-2027-00042"
    assert DocumentSequence.format("RCT", 2030, 123456) == "RCT-2030-123456"


@pytest.mark.django_db(transaction=True)
@pytest.mark.skipif(connection.vendor != "postgresql", reason="row locks need PostgreSQL (sqlite has no SELECT FOR UPDATE)")
def test_concurrent_allocations_never_collide_or_skip():
    per_thread, threads = 25, 4
    results, errors = [], []
    start = threading.Barrier(threads)

    def worker():
        try:
            start.wait()
            for _ in range(per_thread):
                with transaction.atomic():
                    results.append(DocumentSequence.next_number("INV", 2031))
        except Exception as exc:  # surfaced in the assertion below
            errors.append(exc)
        finally:
            connections.close_all()

    pool = [threading.Thread(target=worker) for _ in range(threads)]
    for t in pool:
        t.start()
    for t in pool:
        t.join()
    assert not errors
    expected = [DocumentSequence.format("INV", 2031, n) for n in range(1, per_thread * threads + 1)]
    assert sorted(results) == expected  # no duplicates, no gaps
    assert DocumentSequence.objects.get(prefix="INV", year=2031).last_value == per_thread * threads


@pytest.mark.django_db
def test_invoice_numbers_use_the_term_year(school):
    Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar)
    assert sorted(Invoice.objects.values_list("number", flat=True)) == [
        "INV-2027-00001", "INV-2027-00002", "INV-2027-00003"]
