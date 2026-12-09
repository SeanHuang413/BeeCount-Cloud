from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import func, select
from test_category_delete_validation import _login_web, _register
from test_sean_finance import finance  # noqa: F401
from test_sean_term_deposits import ROOT, create, term  # noqa: F401

from src.models import SyncChange, UserNotificationRead
from src.sean_finance import term_maturity
from src.sean_finance.models import TermDeposit

CENTER = "/api/v1/notifications"


@pytest.fixture
def clock(monkeypatch):
    current = [datetime(2026, 12, 7, 15, 59, tzinfo=timezone.utc)]

    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return current[0].astimezone(tz)

    monkeypatch.setattr(term_maturity, "datetime", Clock)
    monkeypatch.setattr(term_maturity, "observation_zone", lambda: ZoneInfo("Asia/Shanghai"))
    return current


def notices(client, headers):
    response = client.get(CENTER, headers=headers)
    assert response.status_code == 200, response.text
    assert response.headers["Cache-Control"] == "no-store"
    return [row for row in response.json() if row["type"] == "term_deposit_maturity"]


def mark(client, headers, ids):
    assert client.post(CENTER + "/read", headers=headers, json={"ids": ids}).status_code == 204


def test_center_bounds_and_user_isolation_without_financial_writes(term, clock):  # noqa: F811
    client, sessions, headers, uid, _ = term
    rows = [create(client, headers, key=str(n), principal="1000") for n in range(5)]
    with sessions() as db:
        for row, days in zip(rows, [-1, 0, 30, 31, 1], strict=True):
            db.get(TermDeposit, row["id"]).maturity_date = date(2026, 12, 7) + timedelta(days=days)
        db.get(TermDeposit, rows[-1]["id"]).status = "withdrawn"
        db.commit()
        events = db.scalar(select(func.count()).select_from(SyncChange))
    result = notices(client, headers)
    assert [row["days_remaining"] for row in result] == [-1, 0, 30]
    assert all(row["unread"] and row["timezone"] == "Asia/Shanghai" for row in result)
    assert {row["deposit_id"] for row in result} == {row["id"] for row in rows[:3]}
    assert result[0]["principal"] == 1000
    assert "receipt_ids" not in result[0]
    assert client.get(CENTER).status_code == 401
    _register(client, "term-notice-other@example.com")
    other = {"Authorization": "Bearer " + _login_web(client, "term-notice-other@example.com")["access_token"]}
    assert notices(client, other) == []
    mark(client, other, [result[0]["id"]])
    assert notices(client, headers)[0]["unread"]
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(SyncChange)) == events
        assert db.scalar(select(func.count()).select_from(UserNotificationRead)) == 0
        assert db.get(TermDeposit, rows[0]["id"]).status == "active"


def test_receipt_persists_and_only_maturity_phase_reminds_again(term, clock):  # noqa: F811
    client, sessions, headers, _, _ = term
    row = create(client, headers)
    with sessions() as db:
        db.get(TermDeposit, row["id"]).maturity_date = date(2026, 12, 8)
        db.commit()
    [upcoming] = notices(client, headers)
    assert upcoming["days_remaining"] == 1
    mark(client, headers, [upcoming["id"]])
    second = {"Authorization": "Bearer " + _login_web(client, "sean-finance@example.com")["access_token"]}
    [read] = notices(client, second)
    assert read["id"] == upcoming["id"] and not read["unread"]
    # UTC is still Dec 7, but Shanghai has crossed into the maturity day.
    clock[0] += timedelta(minutes=2)
    [due] = notices(client, headers)
    assert due["days_remaining"] == 0 and due["unread"]
    assert due["id"] != upcoming["id"]
    # Reading a stale card must not acknowledge the new due-stage incident.
    mark(client, headers, [upcoming["id"]])
    assert notices(client, headers)[0]["unread"]
    mark(client, headers, [due["id"]])
    clock[0] += timedelta(days=1)
    [overdue] = notices(client, second)
    assert overdue["days_remaining"] == -1
    assert overdue["id"] == due["id"] and not overdue["unread"]
    # Correcting the maturity date is a new incident, unlike daily countdowns.
    with sessions() as db:
        db.get(TermDeposit, row["id"]).maturity_date += timedelta(days=1)
        db.commit()
    [corrected] = notices(client, headers)
    assert corrected["id"] != overdue["id"] and corrected["unread"]


@pytest.mark.parametrize("action", ["withdraw", "renew"])
def test_resolved_deposits_disappear_from_center(term, clock, action):  # noqa: F811
    client, _, headers, _, _ = term
    row = create(client, headers)
    assert len(notices(client, headers)) == 1
    if action == "withdraw":
        response = client.post(ROOT + f"/{row['id']}/close", headers=headers, json={
            "request_id": "close", "revision": 1, "action": "withdraw", "actual_interest": "0",
            "interest_action": "already_recorded", "interest_in_balance_confirmed": True,
        })
    else:
        response = client.post(ROOT + f"/{row['id']}/renew", headers=headers, json={
            "request_id": "renew", "revision": 1, "title": "下一期", "start_date": "2026-12-07",
            "annual_rate": "2", "term_months": 12, "actual_interest": "0", "roll_interest": "0",
            "interest_action": "already_recorded", "interest_in_balance_confirmed": True,
        })
    assert response.status_code == 200, response.text
    assert notices(client, headers) == []
