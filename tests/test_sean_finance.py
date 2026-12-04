import os
from datetime import datetime, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.orm import sessionmaker
from test_category_delete_validation import _login_web, _register
from test_user_global_sync import _make_client

from src.database import Base, get_db
from src.main import app
from src.models import (
    Ledger,
    LedgerMember,
    ReadTxProjection,
    SyncChange,
    User,
    UserAccountProjection,
)
from src.sean_finance.assets import capture
from src.sean_finance.models import AssetCapture

ROOT = "/api/v1/sean-finance"


@pytest.fixture
def finance():
    url = os.environ.get("SEAN_TEST_POSTGRES_URL")
    pg_engine = None
    schema = "sean_test_" + uuid4().hex
    if url:
        pg_engine = create_engine(url)
        with pg_engine.begin() as conn:
            conn.execute(text(f'CREATE SCHEMA "{schema}"'))
        test_engine = pg_engine.execution_options(schema_translate_map={None: schema})
        Base.metadata.create_all(test_engine)
        sessions = sessionmaker(bind=test_engine)

        def override():
            with sessions() as db:
                yield db

        app.dependency_overrides[get_db] = override
        client = TestClient(app)
    else:
        client, sessions = _make_client()
    registered = _register(client, "sean-finance@example.com")
    uid = registered["user"]["id"]
    headers = {"Authorization": "Bearer " + _login_web(client, "sean-finance@example.com")["access_token"]}
    with sessions() as db:
        ledger = Ledger(user_id=uid, external_id="finance", currency="CNY")
        db.add(ledger)
        db.flush()
        lid = ledger.id
        db.add(LedgerMember(ledger_id=lid, user_id=uid, role="owner"))
        db.add_all([UserAccountProjection(user_id=uid, sync_id="cash", name="现金", currency="CNY", initial_balance=1000),
                    UserAccountProjection(user_id=uid, sync_id="bank", name="银行", currency="CNY", initial_balance=0)])
        for sid, kind, amount, date in [("expense", "expense", 100, "2026-01-10"),
                                        ("expense2", "expense", 70, "2026-02-10"),
                                        ("income", "income", 80, "2026-02-11")]:
            db.add(ReadTxProjection(ledger_id=lid, sync_id=sid, user_id=uid, tx_type=kind,
                                   amount=amount, happened_at=datetime.fromisoformat(date).replace(tzinfo=timezone.utc),
                                   account_sync_id="cash", currency_code="CNY"))
        db.add(ReadTxProjection(ledger_id=lid, sync_id="move", user_id=uid, tx_type="transfer", amount=50,
                               happened_at=datetime(2026, 2, 1, tzinfo=timezone.utc),
                               from_account_sync_id="cash", to_account_sync_id="bank"))
        db.commit()
    try:
        yield client, sessions, headers, uid, lid
    finally:
        app.dependency_overrides.clear()
        if pg_engine is not None:
            with pg_engine.begin() as conn:
                conn.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
            pg_engine.dispose()


def claim(client, headers, expense="expense", amount="100"):
    return client.post(ROOT + "/claims", headers=headers,
                       json={"ledger_id": "finance", "expense_id": expense, "amount": amount})


def test_trace_month_boundaries_transfer_and_unchanged_sync(finance):
    client, sessions, headers, _, _ = finance
    with sessions() as db:
        count = db.scalar(select(func.count()).select_from(SyncChange))
    row = client.get(ROOT + "/assets/month/2026-02?tz_offset_minutes=480", headers=headers).json()
    assert row["opening"]["net_worth"] == 900
    assert row["increase"] == 130 and row["decrease"] == 120
    assert row["closing"]["net_worth"] == 910
    assert row["opening"]["net_worth"] + row["increase"] - row["decrease"] == row["closing"]["net_worth"]
    assert len(row["accounts"]) == 2 and row["event_count"] == 3
    assert client.get(ROOT + "/assets/month/2026-13", headers=headers).status_code == 422
    assert client.get(ROOT + "/assets/month/2099-01", headers=headers).status_code == 422
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(SyncChange)) == count


def test_immutable_capture_retries_and_no_backfill(finance):
    client, sessions, headers, _, _ = finance
    first = client.post(ROOT + "/assets/captures", headers=headers, json={"request_id": "retry"})
    assert first.status_code == 200, first.text
    with sessions() as db:
        account = db.scalar(select(UserAccountProjection).where(UserAccountProjection.sync_id == "cash"))
        account.initial_balance = 3000
        db.commit()
    same = client.post(ROOT + "/assets/captures", headers=headers, json={"request_id": "retry"}).json()
    assert first.json() == same
    fresh = client.post(ROOT + "/assets/captures", headers=headers, json={"request_id": "new"}).json()
    assert fresh["totals"]["net_worth"] - same["totals"]["net_worth"] == 2000
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(AssetCapture)) == 2
    rows = client.get(ROOT + "/assets/captures", headers=headers).json()
    assert len(rows) == 1 and rows[0]["id"] == fresh["id"]


def test_partial_receipts_global_allocation_and_retries(finance):
    client, _, headers, _, _ = finance
    first = claim(client, headers)
    assert first.status_code == 200, first.text
    cid = first.json()["id"]
    assert claim(client, headers).json()["id"] == cid
    assert claim(client, headers, amount="101").status_code == 422
    def pay(target, amount):
        return client.post(ROOT + f"/claims/{target}/receipts", headers=headers,
                           json={"income_id": "income", "amount": amount})
    assert pay(cid, "60").status_code == 200
    assert pay(cid, "60").status_code == 200
    second = claim(client, headers, "expense2", "70").json()["id"]
    assert pay(second, "21").status_code == 409
    assert pay(second, "20").status_code == 200
    rows = client.get(ROOT + "/claims?ledger_id=finance", headers=headers).json()
    by_id = {r["id"]: r for r in rows}
    assert by_id[cid]["remaining"] == 40 and by_id[second]["remaining"] == 50
    receipt = by_id[cid]["receipts"][0]["id"]
    assert client.delete(ROOT + f"/claims/{cid}/receipts/{receipt}", headers=headers).status_code == 204
    assert client.delete(ROOT + f"/claims/{cid}", headers=headers).status_code == 204


def test_deleted_or_edited_source_is_flagged_and_other_users_are_isolated(finance):
    client, sessions, headers, _, lid = finance
    cid = claim(client, headers).json()["id"]
    assert client.post(ROOT + f"/claims/{cid}/receipts", headers=headers,
                       json={"income_id": "income", "amount": "30"}).status_code == 200
    with sessions() as db:
        income = db.get(ReadTxProjection, (lid, "income"))
        income.amount = 20
        db.commit()
    row = client.get(ROOT + "/claims?ledger_id=finance", headers=headers).json()[0]
    assert row["review_required"] and row["received"] == 0
    _register(client, "sean-other@example.com")
    other = {"Authorization": "Bearer " + _login_web(client, "sean-other@example.com")["access_token"]}
    assert client.get(ROOT + "/claims?ledger_id=finance", headers=other).status_code == 404
    assert client.delete(ROOT + f"/claims/{cid}", headers=other).status_code == 404
    assert client.get(ROOT + "/assets/captures", headers=other).json() == []
    assert client.get(ROOT + "/assets/captures").status_code == 401


def test_capture_keeps_account_currency_and_records_missing_rates(finance):
    _, sessions, _, uid, _ = finance
    with sessions() as db:
        db.add(UserAccountProjection(user_id=uid, sync_id="usd", name="USD", currency="USD", initial_balance=10))
        db.flush()
        result = capture(db, db.get(User, uid), "test")
        assert set(result.payload["missing_currencies"]) == {"CNY", "USD"}
        assert result.payload["currency"] == ""
        assert len(result.payload["accounts"]) == 3


def test_receipts_reject_currency_changes_and_future_income(finance):
    client, sessions, headers, _, lid = finance
    cid = claim(client, headers).json()["id"]
    with sessions() as db:
        income = db.get(ReadTxProjection, (lid, "income"))
        income.currency_code = "USD"
        db.commit()
    url = ROOT + f"/claims/{cid}/receipts"
    assert client.post(url, headers=headers, json={"income_id": "income", "amount": "10"}).status_code == 422
    with sessions() as db:
        income = db.get(ReadTxProjection, (lid, "income"))
        income.currency_code = "CNY"
        income.happened_at = datetime(2099, 1, 1, tzinfo=timezone.utc)
        db.commit()
    assert client.post(url, headers=headers, json={"income_id": "income", "amount": "10"}).status_code == 409


def test_trace_local_month_boundary_and_missing_account_warnings(finance):
    client, sessions, headers, uid, lid = finance
    with sessions() as db:
        db.add(ReadTxProjection(ledger_id=lid, sync_id="boundary", user_id=uid, tx_type="income",
                               amount=25, happened_at=datetime(2026, 1, 31, 18, tzinfo=timezone.utc),
                               account_sync_id="cash", currency_code="CNY"))
        db.add(ReadTxProjection(ledger_id=lid, sync_id="missing", user_id=uid, tx_type="expense",
                               amount=999, happened_at=datetime(2026, 2, 3, tzinfo=timezone.utc),
                               account_sync_id="deleted-account", currency_code="CNY"))
        db.add(ReadTxProjection(ledger_id=lid, sync_id="next-month", user_id=uid, tx_type="income",
                               amount=200, happened_at=datetime(2026, 2, 28, 18, tzinfo=timezone.utc),
                               account_sync_id="cash", currency_code="CNY"))
        db.commit()
    row = client.get(ROOT + "/assets/month/2026-02?tz_offset_minutes=480", headers=headers).json()
    assert row["opening"]["net_worth"] == 900
    assert row["closing"]["net_worth"] == 935
    assert row["unmatched_effects"] == 1


def test_scheduler_observes_once_per_slot_without_inventing_missing_months(finance, monkeypatch):
    _, sessions, _, _, _ = finance
    from src.sean_finance import assets, lifecycle

    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 2, 28, 23, 56, tzinfo=timezone.utc)

    monkeypatch.setattr(lifecycle, "SessionLocal", sessions)
    monkeypatch.setattr(lifecycle, "datetime", Clock)
    monkeypatch.setattr(lifecycle, "observation_zone", lambda: timezone.utc)
    monkeypatch.setattr(assets, "observation_zone", lambda: timezone.utc)
    lifecycle.capture_due()
    lifecycle.capture_due()
    with sessions() as db:
        rows = list(db.scalars(select(AssetCapture)))
        assert len(rows) == 2
        assert {row.month for row in rows} == {"2026-02"}
        assert {row.capture_key for row in rows} == {"enabled:2026-02", "daily:2026-02-28"}
