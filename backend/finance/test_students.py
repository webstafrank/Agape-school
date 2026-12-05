"""GET /api/finance/students/ and the school_class filter on fee options.

The bursar picks students (opt-in grid, later payments) without access to /api/admin/users/.
This list must stay narrow: name, admission number and class, nothing a guardian typed in.
"""
import pytest

from .conftest import client_for
from .models import Invoice

URL = "/api/finance/students/"


@pytest.fixture
def bursar(school):
    return client_for(school.bursar)


def ids(res):
    return [row["id"] for row in res.json()]


def test_lists_active_students_with_class_and_nothing_private(school, bursar):
    school.student("S-GONE", school.g4_blue, active=False, first_name="Gone")
    res = bursar.get(URL)
    assert res.status_code == 200
    assert ids(res) == [school.amy.pk, school.ben.pk, school.cal.pk]  # first-name order, inactive left out
    amy = res.json()[0]
    assert amy == {
        "id": school.amy.pk, "username": "S-AMY", "name": "Amy",
        "school_class": {"id": school.g4_blue.pk, "name": "Grade 4 Blue", "grade": "grade-4",
                         "grade_label": "Grade 4", "year": 2027},
    }


def test_student_without_class_has_null_class(school, bursar):
    lost = school.student("S-LOST", None, first_name="Lost")
    row = next(r for r in bursar.get(URL).json() if r["id"] == lost.pk)
    assert row["school_class"] is None


def test_filters_by_class_grade_and_search(school, bursar):
    assert ids(bursar.get(URL, {"school_class": school.g4_red.pk})) == [school.ben.pk]
    assert ids(bursar.get(URL, {"grade": "grade-4"})) == [school.amy.pk, school.ben.pk]
    assert ids(bursar.get(URL, {"q": "s-ca"})) == [school.cal.pk]
    assert ids(bursar.get(URL, {"q": "amy"})) == [school.amy.pk]


def test_search_matches_every_word_across_first_and_last_name(school, bursar):
    """The payment screen searches by full name: "first last" spans two columns."""
    jane = school.student("S-JW1", school.g4_blue, first_name="Jane")
    jane.last_name = "Wanjiru"
    jane.save()
    other = school.student("S-JW2", school.g4_blue, first_name="Jane")  # no last name
    assert ids(bursar.get(URL, {"q": "Jane Wanjiru"})) == [jane.pk]
    assert ids(bursar.get(URL, {"q": "wanjiru  jane"})) == [jane.pk]  # any order, extra blanks
    assert ids(bursar.get(URL, {"q": "jane s-jw"})) == [other.pk, jane.pk]  # name + admission no.; blank last name sorts first
    assert ids(bursar.get(URL, {"q": "Jane Nobody"})) == []
    assert ids(bursar.get(URL, {"q": "   "})) == ids(bursar.get(URL))  # blank = everyone


@pytest.mark.parametrize("params", [{"school_class": "abc"}, {"school_class": "1.5"}, {"grade": "grade-99"}])
def test_bad_filters_are_400_not_empty(bursar, params):
    assert bursar.get(URL, params).status_code == 400


def test_staff_and_students_are_refused(school):
    assert client_for(school.teacher).get(URL).status_code == 403
    assert client_for(school.amy).get(URL).status_code == 403


def test_admin_may_read(school):
    assert client_for(school.admin).get(URL).status_code == 200


def test_no_detail_route(school, bursar):
    assert bursar.get(f"{URL}{school.amy.pk}/").status_code == 404


def test_fee_options_filter_by_class(school, bursar):
    a = school.opt_in(school.amy, school.lunch)
    school.opt_in(school.ben, school.lunch)
    res = bursar.get("/api/finance/fee-options/", {"school_class": school.g4_blue.pk})
    assert res.status_code == 200
    assert [r["id"] for r in res.json()] == [a.pk]
    assert bursar.get("/api/finance/fee-options/", {"school_class": "x"}).status_code == 400


# --- GET /api/finance/setup-status/ -------------------------------------------------

STATUS = "/api/finance/setup-status/"


def test_setup_status_counts_one_term(school, bursar):
    school.opt_in(school.amy, school.lunch)
    school.opt_in(school.cal, school.lunch)
    Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar)
    res = bursar.get(STATUS, {"term": school.t1.pk})
    assert res.status_code == 200
    assert res.json() == {
        "term": school.t1.pk,
        "active_items": 4,
        "active_optional_items": 2,
        "grades_priced": ["grade-4", "grade-7"],  # pp1 has only an optional row: not priced
        "grades_locked": ["grade-4", "grade-7"],
        "grades_with_students": ["grade-4", "grade-7"],
        "students_to_invoice": 0,
        "opt_ins": 2,
        "open_invoices": 3,
    }
    empty = bursar.get(STATUS, {"term": school.t2.pk}).json()
    assert (empty["grades_priced"], empty["grades_locked"], empty["open_invoices"]) == ([], [], 0)


def test_setup_status_ignores_voided_invoices_and_inactive_items(school, bursar):
    Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar)
    for inv in Invoice.objects.filter(grade="grade-7"):
        inv.void(by=school.bursar, reason="wrong class")
    school.activity.is_active = False
    school.activity.save()
    body = bursar.get(STATUS, {"term": school.t1.pk}).json()
    assert body["open_invoices"] == 2
    assert body["grades_locked"] == ["grade-4"]
    assert body["active_items"] == 3


def test_setup_status_counts_students_still_to_invoice(school, bursar):
    """Matches generate_for_term's eligibility: a partial run must not look finished."""
    school.student("S-PIP", school.pp1, first_name="Pip")          # pp1: only an optional fee
    school.student("S-OLD", school.g4_2026, first_name="Old")      # class from another year
    school.student("S-OFF", school.g7, active=False, first_name="Off")
    school.student("S-NEW", None, first_name="New")                # not in a class
    before = bursar.get(STATUS, {"term": school.t1.pk}).json()
    assert before["students_to_invoice"] == 3                     # Amy, Ben, Cal
    assert before["grades_with_students"] == ["pp1", "grade-4", "grade-7"]

    Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar)
    assert bursar.get(STATUS, {"term": school.t1.pk}).json()["students_to_invoice"] == 0
    Invoice.objects.get(student=school.cal, term=school.t1).void(by=school.bursar, reason="re-issue")
    assert bursar.get(STATUS, {"term": school.t1.pk}).json()["students_to_invoice"] == 1


@pytest.mark.parametrize("params", [{}, {"term": "x"}, {"term": 999999}])
def test_setup_status_needs_a_real_term(bursar, params):
    assert bursar.get(STATUS, params).status_code == 400


def test_setup_status_refuses_staff_and_students(school):
    assert client_for(school.teacher).get(STATUS, {"term": school.t1.pk}).status_code == 403
    assert client_for(school.amy).get(STATUS, {"term": school.t1.pk}).status_code == 403
    assert client_for(school.admin).get(STATUS, {"term": school.t1.pk}).status_code == 200
