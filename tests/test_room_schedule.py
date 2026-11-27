"""A room's schedule: the taken slots the booking form shows, cached in Redis
(cache-aside, TTL) and cleared after every booking write."""

from datetime import datetime

import fakeredis
import pytest
from sqlalchemy import select, update

from app import cache
from app.models import ClubStatus, Request, RequestStatus, Room
from tests.conftest import auth, make_club
from tests.request_helpers import a_room, act_ok, at, booking_body, create_request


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


def schedule(client, user, room_id):
    response = client.get(f"/api/rooms/{room_id}/bookings", headers=auth(user))
    assert response.status_code == 200, response.text
    return response.json()


def submitted_booking(client, lead, club, room, starts, ends):
    request = create_request(client, lead, club.id, booking_body(room.id, starts, ends))
    act_ok(client, lead, request["id"], "submit")
    return request["id"]


@pytest.mark.usefixtures("redis_client")
def test_lists_held_slots_without_names(client, db, lead, other_lead, club, room):
    submitted_booking(client, lead, club, room, at(14), at(15))
    submitted_booking(client, lead, club, room, at(10), at(11))
    create_request(client, lead, club.id, booking_body(room.id, at(12), at(13)))

    slots = schedule(client, other_lead, room.id)

    assert [set(slot) for slot in slots] == [{"starts_at", "ends_at"}] * 2
    assert [datetime.fromisoformat(slot["starts_at"]) for slot in slots] == [
        datetime.fromisoformat(at(10)),
        datetime.fromisoformat(at(14)),
    ]


def test_works_without_redis(client, monkeypatch, lead, club, room):
    monkeypatch.setattr(cache, "client", None)
    submitted_booking(client, lead, club, room, at(10), at(11))

    assert len(schedule(client, lead, room.id)) == 1


def test_works_when_redis_is_down(client, monkeypatch, lead, club, room):
    server = fakeredis.FakeServer()
    server.connected = False
    monkeypatch.setattr(cache, "client", fakeredis.FakeRedis(server=server))

    submitted_booking(client, lead, club, room, at(10), at(11))

    assert len(schedule(client, lead, room.id)) == 1


@pytest.mark.usefixtures("redis_client")
def test_an_unknown_room_is_404(client, db, lead):
    missing = db.scalar(select(Room.id).order_by(Room.id.desc())) + 1
    response = client.get(f"/api/rooms/{missing}/bookings", headers=auth(lead))
    assert response.status_code == 404


def test_a_second_read_is_served_from_the_cache(
    client, db, lead, club, room, redis_client
):
    request_id = submitted_booking(client, lead, club, room, at(10), at(11))
    assert len(schedule(client, lead, room.id)) == 1

    # Behind the cache's back: no service call, so nothing clears the key.
    db.execute(
        update(Request)
        .where(Request.id == request_id)
        .values(status=RequestStatus.cancelled, awaiting_role=None)
    )
    db.flush()

    assert len(schedule(client, lead, room.id)) == 1
    assert redis_client.ttl(f"room-schedule:{room.id}") > 0


def test_submit_and_cancel_clear_the_cached_schedule(
    client, lead, club, room, redis_client
):
    request = create_request(
        client, lead, club.id, booking_body(room.id, at(10), at(11))
    )
    assert schedule(client, lead, room.id) == []

    act_ok(client, lead, request["id"], "submit")
    assert len(schedule(client, lead, room.id)) == 1

    act_ok(client, lead, request["id"], "cancel")
    assert schedule(client, lead, room.id) == []


@pytest.mark.parametrize("action", ["approve", "reject"])
def test_an_approvers_decision_clears_the_cached_schedule(
    client, admin, lead, club, room, redis_client, action
):
    request_id = submitted_booking(client, lead, club, room, at(10), at(11))
    act_ok(client, admin, request_id, "start-review")
    schedule(client, lead, room.id)
    assert redis_client.keys("room-schedule:*")

    act_ok(client, admin, request_id, action, note="Decided")

    assert redis_client.keys("room-schedule:*") == []


def test_moving_a_booking_clears_both_rooms(
    client, db, admin, lead, club, room, redis_client
):
    other_room = db.scalars(select(Room).where(Room.id != room.id)).first()
    request_id = submitted_booking(client, lead, club, room, at(10), at(11))
    act_ok(client, admin, request_id, "start-review")
    act_ok(client, admin, request_id, "request-changes", note="Use another room")
    assert len(schedule(client, lead, room.id)) == 1
    assert schedule(client, lead, other_room.id) == []

    moved = client.patch(
        f"/api/requests/{request_id}",
        json={"details": booking_body(other_room.id, at(10), at(11))["details"]},
        headers=auth(lead),
    )
    assert moved.status_code == 200, moved.text

    assert schedule(client, lead, room.id) == []
    assert len(schedule(client, lead, other_room.id)) == 1
