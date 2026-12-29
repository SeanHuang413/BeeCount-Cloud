from uuid import uuid4

# ruff: noqa: F811
import pytest
from sqlalchemy import select
from test_category_delete_validation import _login_web, _register
from test_sean_finance import finance  # noqa: F401
from test_user_global_sync import _push

from src.models import SyncChange, UserAccountProjection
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

    def post(**payload):
        return client.post(ROOT, headers=headers, json={
            "action": "create", "account_id": "benefit", "request_id": str(uuid4()),
            "revision": get()["revision"], "day": "2025-01-02", "label": "单位缴纳",
            "cents": 1001, **payload,
        })
    return get, post


def test_recent_projects_use_input_order_without_reordering_ledger(benefits):
    get, post = benefits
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
    get, post = benefits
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
    get, post = benefits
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
    get, post = benefits
    assert post(cents=-10001).status_code == 422
    assert post(account_id="cash").status_code == 404
    with sessions() as db:
        assert db.scalar(select(BenefitEntry)) is None
        assert db.scalar(select(SyncChange)) is None
    _register(client, "other-benefit@example.com")
    other = {"Authorization": "Bearer " + _login_web(client, "other-benefit@example.com")["access_token"]}
    assert client.get(ROOT, headers=other).json() == []
    assert get()["balance"] == 10000
