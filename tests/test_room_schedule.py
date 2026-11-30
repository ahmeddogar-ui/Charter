"""A room's schedule for one campus day: the taken slots the booking form
shows, cached in Redis (cache-aside, TTL) and cleared after every booking
write."""

from datetime import date, datetime, time, timedelta

import fakeredis
import pytest
from sqlalchemy import select, update

from app import cache
from app.models import ClubStatus, Request, RequestStatus, Room
from app.services.requests import CAMPUS_TIME_ZONE
from tests.conftest import auth, make_club
from tests.request_helpers import a_room, act_ok, booking_body, create_request

DAY = date.today() + timedelta(days=7)


def campus(hour: int, day: date = DAY) -> str:
    return datetime.combine(day, time(hour), tzinfo=CAMPUS_TIME_ZONE).isoformat()


@pytest.fixture
def club(db, lead):
    return make_club(db, lead, status=ClubStatus.approved)


@pytest.fixture
def room(db):
    return a_room(db)


@pytest.fixture
def redis_client(monkeypatch):
    client = fakeredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr(cache, "client", client)
    return client


def schedule(client, user, room_id, day=DAY):
    response = client.get(
        f"/api/rooms/{room_id}/bookings",
        params={"day": day.isoformat()},
        headers=auth(user),
    )
    assert response.status_code == 200, response.text
    return response.json()


def starts(slots):
    return [datetime.fromisoformat(slot["starts_at"]) for slot in slots]


def submitted_booking(client, lead, club, room, starts_at, ends_at):
    body = booking_body(room.id, starts_at, ends_at)
    request = create_request(client, lead, club.id, body)
    act_ok(client, lead, request["id"], "submit")
    return request["id"]


@pytest.mark.usefixtures("redis_client")
def test_lists_the_days_held_slots_without_names(client, lead, other_lead, club, room):
    submitted_booking(client, lead, club, room, campus(14), campus(15))
    submitted_booking(client, lead, club, room, campus(10), campus(11))
    next_day = DAY + timedelta(days=1)
    submitted_booking(
        client, lead, club, room, campus(10, next_day), campus(11, next_day)
    )
    create_request(client, lead, club.id, booking_body(room.id, campus(12), campus(13)))

    slots = schedule(client, other_lead, room.id)

    assert [set(slot) for slot in slots] == [{"starts_at", "ends_at"}] * 2
    assert starts(slots) == [
        datetime.fromisoformat(campus(10)),
        datetime.fromisoformat(campus(14)),
    ]


@pytest.mark.usefixtures("redis_client")
def test_a_booking_past_midnight_shows_on_both_days(client, lead, club, room):
    next_day = DAY + timedelta(days=1)
    submitted_booking(client, lead, club, room, campus(22), campus(2, next_day))

    assert len(schedule(client, lead, room.id)) == 1
    assert len(schedule(client, lead, room.id, next_day)) == 1


def test_works_without_redis(client, monkeypatch, lead, club, room):
    monkeypatch.setattr(cache, "client", None)
    submitted_booking(client, lead, club, room, campus(10), campus(11))

    assert len(schedule(client, lead, room.id)) == 1


def test_works_when_redis_is_down(client, monkeypatch, lead, club, room):
    server = fakeredis.FakeServer()
    server.connected = False
    monkeypatch.setattr(cache, "client", fakeredis.FakeRedis(server=server))

    submitted_booking(client, lead, club, room, campus(10), campus(11))

    assert len(schedule(client, lead, room.id)) == 1


@pytest.mark.usefixtures("redis_client")
def test_an_unknown_room_is_404_and_a_day_is_required(client, db, lead, room):
    missing = db.scalar(select(Room.id).order_by(Room.id.desc())) + 1
    unknown = client.get(
        f"/api/rooms/{missing}/bookings",
        params={"day": DAY.isoformat()},
        headers=auth(lead),
    )
    no_day = client.get(f"/api/rooms/{room.id}/bookings", headers=auth(lead))

    assert unknown.status_code == 404
    assert no_day.status_code == 422


def test_a_second_read_is_served_from_the_cache(
    client, db, lead, club, room, redis_client
):
    request_id = submitted_booking(client, lead, club, room, campus(10), campus(11))
    assert len(schedule(client, lead, room.id)) == 1

    # Behind the cache's back: no service call, so nothing clears the key.
    db.execute(
        update(Request)
        .where(Request.id == request_id)
        .values(status=RequestStatus.cancelled, awaiting_role=None)
    )
    db.flush()

    assert len(schedule(client, lead, room.id)) == 1
    assert redis_client.ttl(f"room-schedule:{room.id}:{DAY.isoformat()}") > 0


def test_submit_and_cancel_clear_the_cached_day(client, lead, club, room, redis_client):
    body = booking_body(room.id, campus(10), campus(11))
    request = create_request(client, lead, club.id, body)
    assert schedule(client, lead, room.id) == []

    act_ok(client, lead, request["id"], "submit")
    assert len(schedule(client, lead, room.id)) == 1

    act_ok(client, lead, request["id"], "cancel")
    assert schedule(client, lead, room.id) == []


@pytest.mark.parametrize("action", ["approve", "reject"])
def test_an_approvers_decision_clears_the_cached_day(
    client, admin, lead, club, room, redis_client, action
):
    request_id = submitted_booking(client, lead, club, room, campus(10), campus(11))
    act_ok(client, admin, request_id, "start-review")
    schedule(client, lead, room.id)
    assert redis_client.keys("room-schedule:*")

    act_ok(client, admin, request_id, action, note="Decided")

    assert redis_client.keys("room-schedule:*") == []


def test_moving_a_booking_clears_the_old_and_new_room_and_day(
    client, db, admin, lead, club, room, redis_client
):
    other_room = db.scalars(select(Room).where(Room.id != room.id)).first()
    later = DAY + timedelta(days=2)
    request_id = submitted_booking(client, lead, club, room, campus(10), campus(11))
    act_ok(client, admin, request_id, "start-review")
    act_ok(client, admin, request_id, "request-changes", note="Use another room")
    assert len(schedule(client, lead, room.id)) == 1
    assert schedule(client, lead, other_room.id, later) == []

    moved = client.patch(
        f"/api/requests/{request_id}",
        json={
            "details": booking_body(
                other_room.id, campus(10, later), campus(11, later)
            )["details"]
        },
        headers=auth(lead),
    )
    assert moved.status_code == 200, moved.text

    assert schedule(client, lead, room.id) == []
    assert len(schedule(client, lead, other_room.id, later)) == 1
