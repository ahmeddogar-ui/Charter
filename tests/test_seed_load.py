"""seed-load: a production-scale dataset for load tests, generated with bulk
inserts into a database of its own. Tested here at a small scale."""

import pytest
from sqlalchemy import func, select

from app.cli import main
from app.exceptions import Conflict
from app.models import (
    Clubs,
    ClubStatus,
    Event,
    Request,
    RequestType,
    Room,
    User,
    UserRole,
)
from app.seed_load import LOAD_ADMIN_EMAIL, LOAD_LEAD_EMAIL, LoadSizes, seed_load
from tests.conftest import make_user

SMALL = LoadSizes(users=60, clubs=40, rooms=8, bookings=400, funding_requests=80)


def count(db, *conditions, model=Request) -> int:
    return db.scalar(select(func.count()).select_from(model).where(*conditions))


def test_builds_the_requested_sizes(db):
    seed_load(db, SMALL)

    assert count(db, model=User) == SMALL.users
    assert count(db, model=Clubs) == SMALL.clubs
    assert count(db, model=Room) == SMALL.rooms
    assert count(db, Request.request_type == RequestType.room_booking) == 400
    assert count(db, Request.request_type == RequestType.funding) == 80
    assert count(db, model=Event) > count(db)
    statuses = set(db.scalars(select(Clubs.status).distinct()))
    assert statuses == set(ClubStatus)


def test_has_known_logins_and_an_approved_club_for_the_lead(db):
    seed_load(db, SMALL)

    admin = db.scalar(select(User).where(User.email == LOAD_ADMIN_EMAIL))
    lead = db.scalar(select(User).where(User.email == LOAD_LEAD_EMAIL))

    assert admin.role == UserRole.admin
    assert count(
        db,
        Clubs.submitter_id == lead.id,
        Clubs.status == ClubStatus.approved,
        model=Clubs,
    )


def test_commits_its_planner_statistics(committed_db):
    # As many rooms as the migration seeds, so no room outlives the test
    # (committed_db empties every table but rooms).
    sizes = LoadSizes(users=60, clubs=40, rooms=5, bookings=400, funding_requests=80)
    seed_load(committed_db, sizes)

    # ANALYZE is transactional: left open, closing the session rolls the
    # statistics back and the planner has none.
    assert not committed_db.in_transaction()


def test_refuses_a_database_that_already_has_users(db):
    make_user(db)
    with pytest.raises(Conflict):
        seed_load(db, SMALL)


def test_the_command_refuses_a_database_not_named_for_load_tests(capsys):
    assert main(["seed-load"]) == 1
    assert "load" in capsys.readouterr().err
