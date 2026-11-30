"""Operator commands, run against the database in DATABASE_URL.

uv run python -m app.cli make-admin someone@example.com
uv run python -m app.cli seed-demo
uv run python -m app.cli reset-demo --yes   # back to a fresh demo, visitors' data wiped
uv run python -m app.cli seed-load     # into a database named *load*
"""

import argparse
import sys

from sqlalchemy.engine import make_url

from app.core.config import settings
from app.database import SessionLocal
from app.exceptions import Conflict
from app.seed import (
    DEMO_ADMIN_EMAIL,
    DEMO_FINANCE_EMAIL,
    DEMO_LEAD_EMAIL,
    DEMO_PASSWORD,
    demo_data_exists,
    reset_demo,
    seed_demo,
)
from app.seed_load import (
    LOAD_ADMIN_EMAIL,
    LOAD_FINANCE_EMAIL,
    LOAD_LEAD_EMAIL,
    LOAD_PASSWORD,
    seed_load,
)
from app.services.auth import make_admin

# seed-load writes ~300,000 generated rows: only into a database whose name
# says it is for load tests, never the dev or demo one.
LOAD_DATABASE_MARKER = "load"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    make_admin_command = commands.add_parser(
        "make-admin", help="give an existing user the admin role"
    )
    make_admin_command.add_argument("email")
    commands.add_parser(
        "seed-demo", help="create a demo admin, a demo club lead and their clubs"
    )
    reset_demo_command = commands.add_parser(
        "reset-demo",
        help="wipe a demo database, visitors' data included, and seed it again",
    )
    reset_demo_command.add_argument(
        "--yes", action="store_true", help="confirm: this deletes every user's data"
    )
    commands.add_parser(
        "seed-load",
        help="generate a production-scale dataset into an empty *load* database",
    )
    args = parser.parse_args(argv)

    if args.command == "seed-demo":
        return _seed_demo()
    if args.command == "seed-load":
        return _seed_load()
    if args.command == "reset-demo":
        return _reset_demo(confirmed=args.yes)
    return _make_admin(args.email)


def _make_admin(email: str) -> int:
    with SessionLocal() as db:
        try:
            user = make_admin(db, email)
        except Conflict as error:
            print(error, file=sys.stderr)
            return 1
    if user is None:
        print(f"No user with email {email}", file=sys.stderr)
        return 1
    print(f"{user.email} is now an admin")
    return 0


def _seed_demo() -> int:
    with SessionLocal() as db:
        if demo_data_exists(db):
            print("Demo data already exists", file=sys.stderr)
            return 1
        seed_demo(db)
    print(f"Admin:     {DEMO_ADMIN_EMAIL} / {DEMO_PASSWORD}")
    print(f"Finance:   {DEMO_FINANCE_EMAIL} / {DEMO_PASSWORD}")
    print(f"Club lead: {DEMO_LEAD_EMAIL} / {DEMO_PASSWORD}")
    return 0


def _reset_demo(confirmed: bool) -> int:
    if not confirmed:
        print(
            "reset-demo deletes every user's data and seeds the demo again; "
            "run it with --yes to confirm",
            file=sys.stderr,
        )
        return 1
    with SessionLocal() as db:
        try:
            reset_demo(db)
        except Conflict as error:
            print(error, file=sys.stderr)
            return 1
    print("The demo is reset")
    return 0


def _seed_load() -> int:
    database = make_url(settings.DATABASE_URL).database or ""
    if LOAD_DATABASE_MARKER not in database:
        print(
            f"Refusing to seed {database!r}: seed-load only writes to a database "
            f"whose name contains {LOAD_DATABASE_MARKER!r}",
            file=sys.stderr,
        )
        return 1
    with SessionLocal() as db:
        try:
            seed_load(db)
        except Conflict as error:
            print(error, file=sys.stderr)
            return 1
    print(f"Admin:     {LOAD_ADMIN_EMAIL} / {LOAD_PASSWORD}")
    print(f"Finance:   {LOAD_FINANCE_EMAIL} / {LOAD_PASSWORD}")
    print(f"Club lead: {LOAD_LEAD_EMAIL} / {LOAD_PASSWORD}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
