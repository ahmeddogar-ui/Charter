"""A production-scale dataset for load tests (`python -m app.cli seed-load`):
about 3,000 users, 1,000 clubs in every status, 20 rooms, 50,000 room
bookings over two academic years, 10,000 funding requests and the ~200,000
history events they imply.

Rows go in with bulk inserts, not through the services: the services take a
row lock and write one event per call, which would take far longer for no
benefit here. Every row still passes the database's constraints (no double
booking, awaiting_role matches status, ...). The data is random but
reproducible: the same `random_seed` gives the same dataset."""

import random
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from sqlalchemy import func, insert, select, text
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.exceptions import Conflict
from app.models import (
    Clubs,
    ClubStatus,
    Event,
    EventType,
    FundingLineItem,
    Request,
    RequestApproval,
    RequestStatus,
    RequestType,
    Requirement,
    RequirementKind,
    RequirementStatus,
    Room,
    User,
    UserRole,
)
from app.services.clubs import INITIAL_REQUIREMENTS
from app.services.requests import CAMPUS_TIME_ZONE

LOAD_ADMIN_EMAIL = "load-admin@example.com"
LOAD_FINANCE_EMAIL = "load-finance@example.com"
LOAD_LEAD_EMAIL = "load-lead@example.com"
LOAD_PASSWORD = "load-password"

# Two academic years, September to August.
FIRST_DAY = date(2025, 9, 1)
LAST_DAY = date(2027, 8, 31)
# Bookings start on these campus hours and last one or two hours, so two
# bookings of one room never overlap.
BOOKING_START_HOURS = (9, 11, 13, 15, 17, 19)
ADMIN_COUNT = 40
FINANCE_COUNT = 10


@dataclass(frozen=True)
class LoadSizes:
    users: int = 3_000
    clubs: int = 1_000
    rooms: int = 20
    bookings: int = 50_000
    funding_requests: int = 10_000


PRODUCTION_SCALE = LoadSizes()


@dataclass(frozen=True)
class _Stage:
    """Where a generated request stands, and the history that got it there."""

    status: RequestStatus
    awaiting_role: UserRole | None
    approved_steps: int
    events: tuple[EventType, ...]


_CREATED = (EventType.request_created,)
_SUBMITTED = (*_CREATED, EventType.request_submitted)
_IN_REVIEW = (*_SUBMITTED, EventType.request_review_started)
_DRAFT = _Stage(RequestStatus.draft, None, 0, _CREATED)
_WAITING = _Stage(RequestStatus.submitted, UserRole.admin, 0, _SUBMITTED)
_REVIEWING = _Stage(RequestStatus.in_review, UserRole.admin, 0, _IN_REVIEW)
_CHANGES = _Stage(
    RequestStatus.changes_requested,
    None,
    0,
    (*_IN_REVIEW, EventType.request_changes_requested),
)
_REJECTED = _Stage(
    RequestStatus.rejected, None, 0, (*_IN_REVIEW, EventType.request_rejected)
)
_CANCELLED = _Stage(
    RequestStatus.cancelled, None, 0, (*_SUBMITTED, EventType.request_cancelled)
)
_BOOKING_APPROVED = _Stage(
    RequestStatus.approved, None, 1, (*_IN_REVIEW, EventType.request_approved)
)
_FUNDING_AT_FINANCE = _Stage(
    RequestStatus.in_review,
    UserRole.finance_approver,
    1,
    (*_IN_REVIEW, EventType.request_step_approved),
)
_FUNDING_APPROVED = _Stage(
    RequestStatus.approved,
    None,
    2,
    (*_IN_REVIEW, EventType.request_step_approved, EventType.request_approved),
)

# (stage, weight). A booking that has ended was decided long ago; one still
# ahead may be anywhere in its workflow.
_PAST_BOOKING_STAGES = ((_BOOKING_APPROVED, 80), (_REJECTED, 8), (_CANCELLED, 12))
_FUTURE_BOOKING_STAGES = (
    (_BOOKING_APPROVED, 55),
    (_WAITING, 15),
    (_REVIEWING, 10),
    (_CHANGES, 5),
    (_DRAFT, 5),
    (_CANCELLED, 7),
    (_REJECTED, 3),
)
_FUNDING_STAGES = (
    (_FUNDING_APPROVED, 50),
    (_WAITING, 10),
    (_REVIEWING, 8),
    (_FUNDING_AT_FINANCE, 7),
    (_REJECTED, 8),
    (_CHANGES, 5),
    (_DRAFT, 7),
    (_CANCELLED, 5),
)

# The status changes that brought a club to each status.
_CLUB_PATHS: dict[ClubStatus, tuple[tuple[EventType, ClubStatus], ...]] = {
    ClubStatus.drafting: (),
    ClubStatus.submitted: ((EventType.submitted, ClubStatus.submitted),),
}
_CLUB_PATHS[ClubStatus.under_review] = (
    *_CLUB_PATHS[ClubStatus.submitted],
    (EventType.review_started, ClubStatus.under_review),
)
for _decision, _status in (
    (EventType.approved, ClubStatus.approved),
    (EventType.rejected, ClubStatus.rejected),
    (EventType.changes_requested, ClubStatus.changes_requested),
):
    _CLUB_PATHS[_status] = (*_CLUB_PATHS[ClubStatus.under_review], (_decision, _status))

# Share of clubs per status; requests belong to the approved ones.
_CLUB_STATUS_WEIGHTS = {
    ClubStatus.approved: 60,
    ClubStatus.drafting: 8,
    ClubStatus.submitted: 8,
    ClubStatus.under_review: 6,
    ClubStatus.changes_requested: 6,
    ClubStatus.rejected: 12,
}

_FIRST_NAMES = ("Ada", "Priya", "Marcus", "Sofia", "Wei", "Amara", "Diego", "Noor")
_LAST_NAMES = ("Chen", "Patel", "Rossi", "Okafor", "Singh", "Garcia", "Kim", "Haddad")
_CLUB_TOPICS = ("Chess", "Robotics", "Film", "Hiking", "Debate", "Jazz", "Coding")
_FUNDING_ITEMS = ("Venue", "Food", "Printing", "Equipment", "Travel", "Prizes")
_COMMENTS = ("Could you upload the signed form?", "Done, thanks!", "Looks good.")


def seed_load(
    db: Session, sizes: LoadSizes = PRODUCTION_SCALE, random_seed: int = 1
) -> None:
    """Fill an empty database. Refuses one that already has users, so it can't
    mix generated rows into real or demo data."""
    if db.scalar(select(func.count()).select_from(User)):
        raise Conflict("seed-load needs an empty database: this one has users")
    rng = random.Random(random_seed)
    now = datetime.now(UTC)

    users = _insert_users(db, rng, sizes.users, now)
    room_ids = _insert_rooms(db, sizes.rooms)
    approved_clubs = _insert_clubs(db, rng, sizes.clubs, users, now)
    _insert_bookings(db, rng, sizes.bookings, room_ids, approved_clubs, users, now)
    _insert_funding(db, rng, sizes.funding_requests, approved_clubs, users, now)
    db.commit()
    # Fresh planner statistics, as a long-running database would have.
    # ANALYZE is transactional, so it must be committed too.
    db.execute(text("ANALYZE"))
    db.commit()


@dataclass(frozen=True)
class _Users:
    admins: list[int]
    finance: list[int]
    leads: list[int]


def _insert_users(db: Session, rng: random.Random, count: int, now: datetime) -> _Users:
    # Argon2 is slow by design: hash once and share it.
    password_hash = hash_password(LOAD_PASSWORD)
    roles = (
        [UserRole.admin] * ADMIN_COUNT
        + [UserRole.finance_approver] * FINANCE_COUNT
        + [UserRole.club_lead] * (count - ADMIN_COUNT - FINANCE_COUNT)
    )
    known_emails = {0: LOAD_ADMIN_EMAIL, ADMIN_COUNT: LOAD_FINANCE_EMAIL}
    known_emails[ADMIN_COUNT + FINANCE_COUNT] = LOAD_LEAD_EMAIL
    rows = [
        {
            "name": f"{rng.choice(_FIRST_NAMES)} {rng.choice(_LAST_NAMES)}",
            "email": known_emails.get(index, f"load-user-{index}@example.com"),
            "role": role,
            "password_hash": password_hash,
            "created_at": _random_time(rng, _campus_start(FIRST_DAY), now),
        }
        for index, role in enumerate(roles)
    ]
    ids = _insert_returning_ids(db, User, rows)
    return _Users(
        admins=ids[:ADMIN_COUNT],
        finance=ids[ADMIN_COUNT : ADMIN_COUNT + FINANCE_COUNT],
        leads=ids[ADMIN_COUNT + FINANCE_COUNT :],
    )


def _insert_rooms(db: Session, total: int) -> list[int]:
    """Tops up the rooms the migration seeds to `total`."""
    existing = list(db.scalars(select(Room.id).order_by(Room.id)))
    rows = [
        {"name": f"LT {3000 + index}", "building": "Load Test Hall", "capacity": 40}
        for index in range(total - len(existing))
    ]
    return existing + _insert_returning_ids(db, Room, rows)


def _insert_clubs(
    db: Session, rng: random.Random, count: int, users: _Users, now: datetime
) -> list[tuple[int, int]]:
    """Returns the approved clubs as (club id, lead id). The load-test lead
    owns the first club, which is approved, so it can file requests."""
    statuses = [ClubStatus.approved] + rng.choices(
        list(_CLUB_STATUS_WEIGHTS), list(_CLUB_STATUS_WEIGHTS.values()), k=count - 1
    )
    # Every status at least once, whatever the size.
    statuses[1 : 1 + len(ClubStatus)] = list(ClubStatus)
    leads = [users.leads[0]] + [rng.choice(users.leads) for _ in range(count - 1)]
    # Before the last week, so each club's history (a day per step) is past.
    created = [
        _random_time(rng, _campus_start(FIRST_DAY), now - timedelta(days=7))
        for _ in statuses
    ]
    ids = _insert_returning_ids(
        db,
        Clubs,
        [
            {
                "name": f"{rng.choice(_CLUB_TOPICS)} Club {index + 1}",
                "description": "Generated for load testing.",
                "status": status,
                "submitter_id": lead,
                "created_at": created_at,
                "updated_at": created_at,
            }
            for index, (status, lead, created_at) in enumerate(
                zip(statuses, leads, created, strict=True)
            )
        ],
    )

    requirements: list[dict[str, Any]] = []
    events: list[dict[str, Any]] = []
    for club_id, status, lead, created_at in zip(
        ids, statuses, leads, created, strict=True
    ):
        requirements += _requirement_rows(club_id, status)
        events.append(
            _club_event(
                club_id, lead, EventType.created, None, ClubStatus.drafting, created_at
            )
        )
        previous = ClubStatus.drafting
        for step, (event_type, to_status) in enumerate(_CLUB_PATHS[status], start=1):
            actor = (
                lead if event_type == EventType.submitted else rng.choice(users.admins)
            )
            events.append(
                _club_event(
                    club_id,
                    actor,
                    event_type,
                    previous,
                    to_status,
                    created_at + timedelta(days=step),
                )
            )
            previous = to_status
        if status != ClubStatus.drafting:
            for offset, body in enumerate(
                _COMMENTS[: rng.randrange(len(_COMMENTS) + 1)]
            ):
                events.append(
                    {
                        "club_id": club_id,
                        "actor_id": rng.choice((lead, rng.choice(users.admins))),
                        "event_type": EventType.comment_posted,
                        "note": body,
                        "created_at": created_at + timedelta(hours=offset + 1),
                    }
                )
    db.execute(insert(Requirement), requirements)
    db.execute(insert(Event), events)
    return [
        (club_id, lead)
        for club_id, status, lead in zip(ids, statuses, leads, strict=True)
        if status == ClubStatus.approved
    ]


def _requirement_rows(club_id: int, status: ClubStatus) -> list[dict[str, Any]]:
    if status == ClubStatus.drafting:
        requirement_status = RequirementStatus.pending
    elif status == ClubStatus.approved:
        requirement_status = RequirementStatus.approved
    else:
        requirement_status = RequirementStatus.submitted
    return [
        {
            "club_id": club_id,
            "requirement_type": requirement_type,
            "kind": kind,
            "status": requirement_status,
            "link_url": (
                f"https://example.com/{club_id}/{requirement_type.value}"
                if kind == RequirementKind.document
                and requirement_status != RequirementStatus.pending
                else None
            ),
        }
        for requirement_type, kind in INITIAL_REQUIREMENTS
    ]


def _club_event(
    club_id: int,
    actor_id: int,
    event_type: EventType,
    from_status: ClubStatus | None,
    to_status: ClubStatus,
    created_at: datetime,
) -> dict[str, Any]:
    return {
        "club_id": club_id,
        "actor_id": actor_id,
        "event_type": event_type,
        "from_status": from_status,
        "to_status": to_status,
        "created_at": created_at,
    }


def _insert_bookings(
    db: Session,
    rng: random.Random,
    count: int,
    room_ids: list[int],
    clubs: list[tuple[int, int]],
    users: _Users,
    now: datetime,
) -> None:
    days = (LAST_DAY - FIRST_DAY).days + 1
    slots = rng.sample(range(len(room_ids) * days * len(BOOKING_START_HOURS)), count)
    requests: list[tuple[dict[str, Any], _Stage]] = []
    for slot in slots:
        room_index, rest = divmod(slot, days * len(BOOKING_START_HOURS))
        day_index, hour_index = divmod(rest, len(BOOKING_START_HOURS))
        starts_at = datetime.combine(
            FIRST_DAY + timedelta(days=day_index),
            time(BOOKING_START_HOURS[hour_index]),
            tzinfo=CAMPUS_TIME_ZONE,
        )
        ends_at = starts_at + timedelta(hours=rng.choice((1, 2)))
        stages = _PAST_BOOKING_STAGES if ends_at <= now else _FUTURE_BOOKING_STAGES
        club_id, lead = rng.choice(clubs)
        # Filed days before the booking, and before now; its history fits in
        # the hours after that.
        filed_at = min(
            starts_at - timedelta(days=rng.randint(2, 40)), now - timedelta(days=1)
        )
        stage = _pick(rng, stages)
        row = _request_row(
            stage,
            club_id,
            lead,
            filed_at,
            RequestType.room_booking,
            "Room booking",
            room_id=room_ids[room_index],
            booked_during=Range(starts_at, ends_at, bounds="[)"),
        )
        requests.append((row, stage))
    _insert_requests(db, rng, requests, users)


def _insert_funding(
    db: Session,
    rng: random.Random,
    count: int,
    clubs: list[tuple[int, int]],
    users: _Users,
    now: datetime,
) -> None:
    requests = []
    for _ in range(count):
        club_id, lead = rng.choice(clubs)
        filed_at = _random_time(rng, _campus_start(FIRST_DAY), now - timedelta(days=1))
        stage = _pick(rng, _FUNDING_STAGES)
        row = _request_row(
            stage, club_id, lead, filed_at, RequestType.funding, "Event funding"
        )
        requests.append((row, stage))
    request_ids = _insert_requests(db, rng, requests, users)
    db.execute(
        insert(FundingLineItem),
        [
            {
                "request_id": request_id,
                "position": position,
                "description": rng.choice(_FUNDING_ITEMS),
                "amount_cents": rng.randrange(1_000, 200_000),
            }
            for request_id in request_ids
            for position in range(rng.randint(1, 4))
        ],
    )


def _request_row(
    stage: _Stage,
    club_id: int,
    lead: int,
    filed_at: datetime,
    request_type: RequestType,
    title: str,
    room_id: int | None = None,
    booked_during: Range[datetime] | None = None,
) -> dict[str, Any]:
    return {
        "club_id": club_id,
        "request_type": request_type,
        "title": title,
        "status": stage.status,
        "round": 0 if stage.status == RequestStatus.draft else 1,
        "awaiting_role": stage.awaiting_role,
        "created_by_id": lead,
        "room_id": room_id,
        "booked_during": booked_during,
        "created_at": filed_at,
        "updated_at": filed_at + timedelta(hours=len(stage.events)),
    }


def _insert_requests(
    db: Session,
    rng: random.Random,
    requests: list[tuple[dict[str, Any], _Stage]],
    users: _Users,
) -> list[int]:
    """Inserts the requests, then their approvals and history events."""
    rows = [row for row, _ in requests]
    stages = [stage for _, stage in requests]
    ids = _insert_returning_ids(db, Request, rows)
    approvals: list[dict[str, Any]] = []
    events: list[dict[str, Any]] = []
    for request_id, row, stage in zip(ids, rows, stages, strict=True):
        for step in range(stage.approved_steps):
            approvers = users.admins if step == 0 else users.finance
            approvals.append(
                {
                    "request_id": request_id,
                    "round": 1,
                    "step": step,
                    "approver_id": rng.choice(approvers),
                    "approved_at": row["created_at"] + timedelta(hours=step + 3),
                }
            )
        for offset, event_type in enumerate(stage.events):
            lead_action = event_type in (
                EventType.request_created,
                EventType.request_submitted,
                EventType.request_cancelled,
            )
            events.append(
                {
                    "club_id": row["club_id"],
                    "request_id": request_id,
                    "actor_id": row["created_by_id"]
                    if lead_action
                    else rng.choice(users.admins),
                    "event_type": event_type,
                    "created_at": row["created_at"] + timedelta(hours=offset),
                }
            )
    db.execute(insert(RequestApproval), approvals)
    db.execute(insert(Event), events)
    return ids


def _insert_returning_ids(
    db: Session, model: type[Any], rows: Sequence[dict[str, Any]]
) -> list[int]:
    if not rows:
        return []
    return list(
        db.scalars(
            insert(model).returning(model.id, sort_by_parameter_order=True), rows
        )
    )


def _pick(rng: random.Random, weighted: Sequence[tuple[_Stage, int]]) -> _Stage:
    stages, weights = zip(*weighted, strict=True)
    return rng.choices(stages, weights)[0]


def _campus_start(day: date) -> datetime:
    return datetime.combine(day, time(), tzinfo=CAMPUS_TIME_ZONE)


def _random_time(rng: random.Random, start: datetime, end: datetime) -> datetime:
    return start + (end - start) * rng.random()
