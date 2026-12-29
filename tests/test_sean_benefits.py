from datetime import datetime, timezone
from uuid import uuid4

# ruff: noqa: F811
import pytest
from sqlalchemy import event, select
from test_category_delete_validation import _login_web, _register
from test_sean_finance import finance  # noqa: F401
from test_user_global_sync import _push

from src.models import (
    Ledger,
    LedgerMember,
    ReadTxProjection,
    SyncChange,
    User,
    UserAccountProjection,
)
from src.sean_finance.benefits import _legacy_write_state
from src.sean_finance.models import BenefitEntry

ROOT = "/api/v1/sean-finance/benefits"


def mobile(client):
    result = client.post("/api/v1/auth/login", json={
        "email": "sean-finance@example.com", "password": "123456",
        "device_id": "d1", "client_type": "app", "device_name": "pytest", "platform": "test",
    })
    return {"Authorization": "Bearer " + result.json()["access_token"]}


@pytest.fixture
def benefits(finance):
    client, sessions, headers, uid, _ = finance
    with sessions() as db:
        db.add(UserAccountProjection(user_id=uid, sync_id="benefit", name="公积金", currency="CNY",
                                     account_type="social_fund", initial_balance=100, hidden=True))
        db.commit()

    def get():
        response = client.get(ROOT, headers=headers)
        assert response.status_code == 200, response.text
        return response.json()[0]

    def legacy():
        with sessions() as db:
            return _legacy_write_state(db, db.get(User, uid), "benefit")[0]

    def post(**payload):
        return client.post(ROOT, headers=headers, json={
            "action": "create", "account_id": "benefit", "request_id": str(uuid4()),
            "revision": legacy()["revision"], "day": "2025-01-02", "label": "单位缴纳",
            "cents": 1001, **payload,
        })
    return get, post, legacy


def test_official_income_shows_current_balance_without_double_booking(benefits, finance):
    get, post, _ = benefits
    assert post().status_code == 200
    _, sessions, _, uid, lid = finance
    with sessions() as db:
        db.add(ReadTxProjection(ledger_id=lid, user_id=uid, sync_id="official", tx_type="income",
                                amount=25, happened_at=datetime.now(timezone.utc),
                                account_sync_id="benefit", currency_code="CNY"))
        db.commit()
    row = get()
    assert row["balance"] == 13501
    assert post().status_code == 409
    assert "entries" not in row and "recent_labels" not in row
    assert row["official_opening"] == 11001
    assert [e["cents"] for e in row["official_entries"]] == [2500]


def test_mobile_fund_activity_is_read_only_and_tracks_edits(finance, benefits):
    client, sessions, headers, uid, _ = finance
    get, post, _ = benefits
    assert post().status_code == 200
    auth = mobile(client)

    def push(key, payload, action="upsert"):
        _push(client, auth, "finance", "transaction", key, {
            "syncId": key, "happenedAt": "2026-01-03T05:00:00Z", **payload,
        }, action=action)

    with sessions() as db:
        db.add(UserAccountProjection(user_id=uid, sync_id="medical", name="医保", currency="CNY",
                                     account_type="social_fund", initial_balance=0))
        db.commit()
    income = {"type": "income", "accountId": "benefit", "amount": 25, "note": "缴存"}
    push("in", income)
    push("in", {**income, "amount": 35})
    push("out", {"type": "expense", "accountId": "benefit", "amount": 2})
    push("transfer", {"type": "transfer", "fromAccountId": "benefit", "toAccountId": "medical", "amount": 3})
    push("self", {"type": "transfer", "fromAccountId": "benefit", "toAccountId": "benefit", "amount": 8})

    def read():
        return {r["id"]: r for r in client.get(ROOT, headers=headers).json()}

    rows = read()
    fund, medical = rows["benefit"], rows["medical"]
    assert fund["balance"] == 14001 and medical["balance"] == 300
    entries = fund["official_entries"]
    assert sorted(e["cents"] for e in entries) == [-300, -200, 3500]
    assert next(e for e in entries if e["note"] == "缴存")["cents"] == 3500
    assert [e["cents"] for e in entries if e["internal"]] == [-300]
    assert medical["official_entries"][0]["internal"]
    assert read() == rows
    push("in", {}, "delete")
    assert read()["benefit"]["balance"] == 10501
    assert len(read()["benefit"]["official_entries"]) == 2
    with sessions() as db:
        assert len(list(db.scalars(select(BenefitEntry)))) == 2


def test_official_activity_ignores_joined_ledgers_and_preserves_distinct_records(finance, benefits):
    client, sessions, _, uid, lid = finance
    get, _, _ = benefits
    other = _register(client, "other-owner@example.com")["user"]["id"]
    with sessions() as db:
        for owner, external in [(uid, "mine"), (other, "joined")]:
            ledger = Ledger(user_id=owner, external_id=external, currency="CNY")
            db.add(ledger)
            db.flush()
            db.add(LedgerMember(ledger_id=ledger.id, user_id=uid, role="owner" if owner == uid else "viewer"))
            db.add(ReadTxProjection(ledger_id=ledger.id, user_id=owner, sync_id="same", tx_type="income",
                                    amount=10, note=external, happened_at=datetime.now(timezone.utc),
                                    account_sync_id="benefit", currency_code="CNY"))
        db.add(ReadTxProjection(ledger_id=lid, user_id=uid, sync_id="same", tx_type="income",
                                amount=10, note="original", happened_at=datetime.now(timezone.utc),
                                account_sync_id="benefit", currency_code="CNY"))
        db.commit()
    row = get()
    assert row["balance"] == 12000
    assert {e["note"] for e in row["official_entries"]} == {"mine", "original"}
    assert len({e["id"] for e in row["official_entries"]}) == 2


def test_read_uses_only_official_data_even_without_transactions(finance, benefits):
    client, sessions, headers, uid, lid = finance
    _, post, _ = benefits
    assert post().status_code == 200
    with sessions() as db:
        db.add(UserAccountProjection(user_id=uid, sync_id="pension", name="养老保险", currency="CNY",
                                     account_type="insurance", initial_balance=200))
        db.add(ReadTxProjection(ledger_id=lid, user_id=uid, sync_id="premium", tx_type="income",
                                amount=15, happened_at=datetime.now(timezone.utc),
                                account_sync_id="pension", currency_code="CNY"))
        db.commit()
        engine = db.get_bind()

    def reject_manual_query(conn, cursor, statement, parameters, context, executemany):
        assert "sean_benefit_entries" not in statement.lower()

    event.listen(engine, "before_cursor_execute", reject_manual_query)
    try:
        rows = {r["id"]: r for r in client.get(ROOT, headers=headers).json()}
    finally:
        event.remove(engine, "before_cursor_execute", reject_manual_query)
    assert rows["benefit"]["official_entries"] == []
    assert rows["benefit"]["balance"] == 11001
    assert rows["pension"]["balance"] == 21500
    assert [e["cents"] for e in rows["pension"]["official_entries"]] == [1500]
    with sessions() as db:
        assert len(list(db.scalars(select(BenefitEntry)))) == 2


def test_recent_projects_use_input_order_without_reordering_ledger(benefits):
    _, post, get = benefits
    assert get()["recent_labels"] == []
    assert post(label="单位缴纳").status_code == 200
    assert post(label="个人缴纳", day="2024-12-01").status_code == 200
    row = get()
    assert row["recent_labels"] == ["个人缴纳", "单位缴纳"]
    assert row["entries"][0]["label"] == "单位缴纳"
    assert post(label="单位缴纳", day="2024-11-01").status_code == 200
    assert get()["recent_labels"] == ["单位缴纳", "个人缴纳"]


def test_balance_pull_replay_edit_delete(finance, benefits):
    client, sessions, headers, uid, _ = finance
    _, post, get = benefits
    first = get()
    key = str(uuid4())
    response = post(request_id=key)
    assert response.status_code == 200, response.text
    assert post(request_id=key, revision=first["revision"]).json()["idempotency_replayed"]
    assert post(revision=first["revision"]).status_code == 409
    row = get()
    assert row["balance"] == row["expected"] == 11001
    assert row["opening"] == 10000
    assert len(row["entries"]) == 1
    with sessions() as db:
        account = db.get(UserAccountProjection, (uid, "benefit"))
        assert account.initial_balance == 110.01 and account.hidden
        changes = list(db.scalars(select(SyncChange)))
        assert len(changes) == 1
        assert changes[0].scope == "user" and changes[0].ledger_id is None
        assert changes[0].entity_type == "account"
        assert account.source_change_id == changes[0].change_id
    pull = client.get("/api/v1/sync/pull", headers=mobile(client), params={"since": 0})
    assert pull.status_code == 200, pull.text
    assert pull.json()["changes"][0]["payload"]["initialBalance"] == 110.01
    assert post(action="edit", entry_id=row["entries"][0]["id"], cents=-300).status_code == 200
    assert get()["balance"] == 9700
    assert post(action="delete", entry_id=get()["entries"][0]["id"]).status_code == 200
    assert get()["balance"] == 10000 and not get()["entries"]


def test_mobile_change_requires_explicit_reconciliation(finance, benefits):
    client, _, headers, _, _ = finance
    _, post, get = benefits
    assert post().status_code == 200
    previous = get()
    _push(client, mobile(client), None, "account", "benefit", {"syncId": "benefit", "initialBalance": 120})
    assert get()["balance"] == 12000
    assert post(revision=previous["revision"]).status_code == 409
    assert post().status_code == 409
    assert post(action="reconcile").status_code == 200
    assert get()["expected"] == get()["balance"] == 12000
    assert post(cents=-1).status_code == 200
    assert get()["balance"] == 11999


def test_private_and_rollback(finance, benefits):
    client, sessions, _, _, _ = finance
    _, post, get = benefits
    assert post(cents=-10001).status_code == 422
    assert post(account_id="cash").status_code == 404
    with sessions() as db:
        assert db.scalar(select(BenefitEntry)) is None
        assert db.scalar(select(SyncChange)) is None
    _register(client, "other-benefit@example.com")
    other = {"Authorization": "Bearer " + _login_web(client, "other-benefit@example.com")["access_token"]}
    assert client.get(ROOT, headers=other).json() == []
    assert get()["balance"] == 10000
