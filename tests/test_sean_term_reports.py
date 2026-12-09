from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from test_category_delete_validation import _login_web, _register
from test_sean_finance import finance  # noqa: F401
from test_sean_term_deposits import ROOT, create, term  # noqa: F401

from src.models import ReadTxProjection
from src.sean_finance.assets import observation_zone
from src.sean_finance.models import TermDeposit, TermDepositEvent

REPORT = "/api/v1/sean-finance/term-reports"


def test_actual_interest_has_date_and_flags_changed_or_deleted_income(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    row = create(client, headers)
    body = {"request_id": "close", "revision": 1, "action": "withdraw", "actual_interest": "150",
            "ledger_id": "finance", "interest_date": "2025-01-01"}
    assert client.post(ROOT + f"/{row['id']}/close", headers=headers, json=body).status_code == 200
    assert client.post(ROOT + f"/{row['id']}/close", headers=headers, json=body).status_code == 200
    report = client.get(REPORT + "/interest", headers=headers)
    assert report.headers["Cache-Control"] == "no-store"
    records = report.json()["items"]
    assert len(records) == 1 and records[0]["date"] == "2025-01-01"
    assert records[0]["status"] == "matched" and records[0]["amount"] == 150
    with sessions() as db:
        tx = db.scalar(select(ReadTxProjection).where(ReadTxProjection.sync_id == records[0]["transaction_id"]))
        tx.amount = 149
        db.commit()
    assert client.get(REPORT + "/interest", headers=headers).json()["items"][0]["status"] == "modified"
    with sessions() as db:
        db.delete(db.scalar(select(ReadTxProjection).where(ReadTxProjection.sync_id == records[0]["transaction_id"])))
        db.commit()
    assert client.get(REPORT + "/interest", headers=headers).json()["items"][0]["status"] == "deleted"


def test_manual_renewal_counted_once_and_legacy_unknown_date_not_invented(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    row = create(client, headers)
    body = {"request_id": "renew", "revision": 1, "title": "下一期", "start_date": "2025-01-01",
            "annual_rate": "2", "term_months": 12, "actual_interest": "150", "roll_interest": "100",
            "interest_action": "already_recorded", "interest_date": "2025-01-01"}
    assert client.post(ROOT + f"/{row['id']}/renew", headers=headers, json=body).status_code == 200
    records = client.get(REPORT + "/interest", headers=headers).json()["items"]
    assert len(records) == 1 and records[0]["deposit_id"] == row["id"]
    assert records[0]["status"] == "manual" and records[0]["date"] == "2025-01-01"
    with sessions() as db:
        event = db.scalar(select(TermDepositEvent).where(TermDepositEvent.action == "renew"))
        event.payload = {k: v for k, v in event.payload.items() if k != "interest_date"}
        db.commit()
    assert client.get(REPORT + "/interest", headers=headers).json()["items"][0]["date"] is None


def test_notifications_only_active_including_due_today_and_user_private(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    today = datetime.now(timezone.utc).astimezone(observation_zone()).date()
    created = [create(client, headers, key=str(n), principal="1000") for n in range(5)]
    with sessions() as db:
        for row, days in zip(created, [-1, 0, 30, 31, 1], strict=True):
            db.get(TermDeposit, row["id"]).maturity_date = today + timedelta(days=days)
        db.get(TermDeposit, created[-1]["id"]).status = "withdrawn"
        db.commit()
    response = client.get(REPORT + "/notifications", headers=headers)
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json()["today"] == today.isoformat()
    assert response.json()["timezone"] == str(observation_zone())
    result = response.json()["items"]
    assert [r["days_remaining"] for r in result] == [-1, 0, 30]
    _register(client, "term-other@example.com")
    other = {"Authorization": "Bearer " + _login_web(client, "term-other@example.com")["access_token"]}
    for path in ["/interest", "/notifications"]:
        assert client.get(REPORT + path, headers=other).json()["items"] == []
        assert client.get(REPORT + path).status_code == 401
