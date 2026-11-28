"""The admin's activity log: every event in the app, newest first.

Paged by cursor, not offset: a page is the events older than the last one
the reader saw, found by walking idx_events_time (created_at DESC, id DESC)
from there. Its cost is one page of rows however long the log grows, where
an offset page also counted every match (a scan of the whole log) and read
and skipped every row before it."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import or_, tuple_
from sqlalchemy.orm import Session, aliased

from app.exceptions import NotFound
from app.models import (
    Clubs,
    ClubStatus,
    Event,
    EventType,
    Request,
    RequestStatus,
    Requirement,
    RequirementType,
    User,
)


@dataclass(frozen=True)
class ActivityFilters:
    actor_id: int | None = None
    club_id: int | None = None
    event_type: EventType | None = None
    # Inclusive start, exclusive end.
    since: datetime | None = None
    until: datetime | None = None


@dataclass(frozen=True)
class ActivityEntry:
    event: Event
    actor_name: str
    club_name: str | None
    subject_user_name: str | None
    request_title: str | None
    requirement_type: RequirementType | None


@dataclass(frozen=True)
class ActivityPage:
    entries: list[ActivityEntry]
    # The id of the oldest event on this page while older ones match, else None.
    next_cursor: int | None


def list_activity(
    db: Session, filters: ActivityFilters, limit: int, before: int | None
) -> ActivityPage:
    """The `limit` newest matching events older than event `before` (or the
    newest of all). One query: names come from joins, not per-row lookups."""
    actor = aliased(User)
    subject = aliased(User)
    query = (
        db.query(
            Event,
            actor.name,
            Clubs.name,
            subject.name,
            Request.title,
            Requirement.requirement_type,
        )
        .join(actor, actor.id == Event.actor_id)
        .outerjoin(Clubs, Clubs.id == Event.club_id)
        .outerjoin(subject, subject.id == Event.subject_user_id)
        .outerjoin(Request, Request.id == Event.request_id)
        .outerjoin(Requirement, Requirement.id == Event.requirement_id)
        # Drafts are their lead's own until submitted (a draft has never been
        # submitted: neither workflow returns to it). Role changes have no
        # club or request, so the joined status is NULL.
        .filter(
            or_(Clubs.status.is_(None), Clubs.status != ClubStatus.drafting),
            or_(Request.status.is_(None), Request.status != RequestStatus.draft),
        )
    )
    if filters.actor_id is not None:
        query = query.filter(Event.actor_id == filters.actor_id)
    if filters.club_id is not None:
        query = query.filter(Event.club_id == filters.club_id)
    if filters.event_type is not None:
        query = query.filter(Event.event_type == filters.event_type)
    if filters.since is not None:
        query = query.filter(Event.created_at >= filters.since)
    if filters.until is not None:
        query = query.filter(Event.created_at < filters.until)

    if before is not None:
        cursor = db.get(Event, before)
        if cursor is None:
            raise NotFound("Event not found")
        # Events of one transaction share a created_at; the id breaks the tie.
        query = query.filter(
            tuple_(Event.created_at, Event.id) < (cursor.created_at, cursor.id)
        )

    # One row more than the page shows whether an older page exists.
    rows = query.order_by(Event.created_at.desc(), Event.id.desc()).limit(limit + 1)
    entries = [ActivityEntry(*row) for row in rows]
    has_older = len(entries) > limit
    entries = entries[:limit]
    return ActivityPage(
        entries=entries,
        next_cursor=entries[-1].event.id if has_older else None,
    )
