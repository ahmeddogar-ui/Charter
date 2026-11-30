"""Demo accounts (User.is_demo): shared logins on the public demo, so nobody
can rename them, change their password or change their role."""

from app.models import User, UserRole
from app.seed import DEMO_LEADS, seed_demo
from tests.conftest import auth, make_user

DEMO_REFUSAL = (
    "Demo accounts can't be changed. Sign up to try this with your own account."
)


def make_demo_user(db, role=UserRole.club_lead) -> User:
    user = make_user(db, role)
    user.is_demo = True
    db.commit()
    return user


def test_a_demo_account_cannot_be_renamed(client, db):
    demo = make_demo_user(db)

    response = client.patch(
        "/api/auth/me", json={"name": "Someone else"}, headers=auth(demo)
    )

    assert response.status_code == 403
    assert response.json()["detail"] == DEMO_REFUSAL


def test_a_demo_account_cannot_change_its_password(client, db):
    demo = make_demo_user(db)

    response = client.post(
        "/api/auth/me/password",
        json={"current_password": "password", "new_password": "a-new-password"},
        headers=auth(demo),
    )

    assert response.status_code == 403
    assert response.json()["detail"] == DEMO_REFUSAL


def test_an_admin_cannot_change_a_demo_accounts_role(client, db, admin):
    demo = make_demo_user(db)

    response = client.patch(
        f"/api/users/{demo.id}/role", json={"role": "admin"}, headers=auth(admin)
    )

    assert response.status_code == 403
    assert response.json()["detail"] == DEMO_REFUSAL
    db.refresh(demo)
    assert demo.role == UserRole.club_lead


def test_a_demo_admin_can_still_change_a_real_users_role(client, db):
    demo_admin = make_demo_user(db, UserRole.admin)
    visitor = make_user(db)

    response = client.patch(
        f"/api/users/{visitor.id}/role",
        json={"role": "finance_approver"},
        headers=auth(demo_admin),
    )

    assert response.status_code == 200, response.text


def test_ordinary_accounts_are_not_demo_accounts(client, lead):
    assert (
        client.patch(
            "/api/auth/me", json={"name": "Ada"}, headers=auth(lead)
        ).status_code
        == 200
    )


def test_seed_demo_marks_every_account_it_creates(db):
    seed_demo(db)

    emails = [email for _, email in DEMO_LEADS]
    seeded = db.query(User).filter(User.email.in_(emails)).all()
    assert seeded and all(user.is_demo for user in seeded)
