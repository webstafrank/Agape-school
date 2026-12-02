"""Fixtures for the finance tests: a small school with two grades, terms in two years, and users."""
from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from school.models import SchoolClass, StudentProfile, Term

from .models import FeeItem, FeeStructure, StudentFeeOption

User = get_user_model()
D = Decimal


def client_for(user):
    c = APIClient()
    c.force_authenticate(user)
    return c


class School:
    def student(self, username, cls=None, active=True, first_name=""):
        u = User.objects.create_user(username=username, password="pw-not-real-123", role="student",
                                     is_active=active, first_name=first_name)
        StudentProfile.objects.create(user=u, school_class=cls)
        return u

    def fee(self, term, grade, item, amount):
        return FeeStructure.objects.create(term=term, grade=grade, fee_item=item, amount=D(amount))

    def opt_in(self, student, item):
        return StudentFeeOption.objects.create(student=student, fee_item=item, created_by=self.bursar)


@pytest.fixture
def school(db):
    s = School()
    s.bursar = User.objects.create_user(username="BURSAR-1", password="pw-not-real-123", role="bursar",
                                        first_name="Bea", last_name="Bursar")
    s.admin = User.objects.create_user(username="ADMIN-1", password="pw-not-real-123", role="admin")
    s.teacher = User.objects.create_user(username="STAFF-1", password="pw-not-real-123", role="staff")

    s.t1 = Term.objects.create(year=2027, name="term-1", start_date=date(2027, 1, 5), end_date=date(2027, 4, 2))
    s.t2 = Term.objects.create(year=2027, name="term-2", start_date=date(2027, 5, 3), end_date=date(2027, 8, 6))
    s.t_next = Term.objects.create(year=2028, name="term-1", start_date=date(2028, 1, 4), end_date=date(2028, 4, 1))

    s.g4_blue = SchoolClass.objects.create(name="Grade 4 Blue", grade="grade-4", year=2027)
    s.g4_red = SchoolClass.objects.create(name="Grade 4 Red", grade="grade-4", year=2027)
    s.g7 = SchoolClass.objects.create(name="Grade 7 Gold", grade="grade-7", year=2027)
    s.pp1 = SchoolClass.objects.create(name="PP1 Sun", grade="pp1", year=2027)
    s.g4_2026 = SchoolClass.objects.create(name="Grade 4 Blue", grade="grade-4", year=2026)

    s.tuition = FeeItem.objects.create(name="Tuition", sort_order=1)
    s.activity = FeeItem.objects.create(name="Activity", sort_order=2)
    s.lunch = FeeItem.objects.create(name="Lunch", is_optional=True, sort_order=10)
    s.transport = FeeItem.objects.create(name="Transport", is_optional=True, sort_order=11)

    # Fee table, Term 1 2027: Grade 4 and Grade 7 priced; PP1 has only an optional row.
    s.fee(s.t1, "grade-4", s.tuition, "18500.00")
    s.fee(s.t1, "grade-4", s.activity, "1250.50")
    s.fee(s.t1, "grade-4", s.lunch, "4200.00")
    s.fee(s.t1, "grade-7", s.tuition, "24000.00")
    s.fee(s.t1, "grade-7", s.lunch, "4800.00")
    s.fee(s.t1, "pp1", s.lunch, "3000.00")

    s.amy = s.student("S-AMY", s.g4_blue, first_name="Amy")
    s.ben = s.student("S-BEN", s.g4_red, first_name="Ben")
    s.cal = s.student("S-CAL", s.g7, first_name="Cal")
    return s
