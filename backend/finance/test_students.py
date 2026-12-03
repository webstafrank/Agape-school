"""GET /api/finance/students/ and the school_class filter on fee options.

The bursar picks students (opt-in grid, later payments) without access to /api/admin/users/.
This list must stay narrow: name, admission number and class, nothing a guardian typed in.
"""
import pytest

from .conftest import client_for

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
