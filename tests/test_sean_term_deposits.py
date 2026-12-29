from concurrent.futures import ThreadPoolExecutor
from datetime import date

import pytest
from sqlalchemy import func, select
from test_category_delete_validation import _login_web, _register
from test_sean_finance import finance  # noqa: F401

from src.models import (
    Ledger,
    LedgerMember,
    ReadTxProjection,
    SyncChange,
    UserAccountProjection,
    UserCategoryProjection,
)
from src.sean_finance.models import TermDeposit, TermDepositEvent
from src.sean_finance.term_router import eligible, maturity

ROOT = "/api/v1/sean-finance/term-deposits"


def test_bank_metadata_does_not_make_a_credit_or_investment_account_eligible():
    for kind in ("deposit", "receivable"):
        assert not eligible({"name": "银行存款", "account_type": kind, "bank_name": "银行"})
    assert eligible({"name": "招商银行储蓄卡", "account_type": "bank_card", "bank_name": "招商银行"})
    assert eligible({"name": "工商银行储蓄卡", "account_type": None})
    for kind in ["credit_card", "investment", "loan", "insurance", "social_fund"]:
        assert not eligible({"name": "银行账户", "account_type": kind, "bank_name": "招商银行"})


@pytest.fixture
def term(finance):  # noqa: F811 - imported pytest fixture
    client, sessions, headers, uid, lid = finance
    with sessions() as db:
        account = db.get(UserAccountProjection, (uid, "bank"))
        account.initial_balance = 19950  # The existing transfer adds 50: total 20,000.
        account.bank_name = "招商银行"
        account.account_type = "bank_card"
        db.commit()
    return client, sessions, headers, uid, lid


def draft(key="create", **extra):
    return {"request_id": key, "title": "招商定期", "account_id": "bank", "principal": "10000",
            "annual_rate": "1.5", "term_months": 12, "start_date": "2024-01-01", **extra}


def create(client, headers, key="create", **extra):
    response = client.post(ROOT, headers=headers, json=draft(key, **extra))
    assert response.status_code == 200, response.text
    return response.json()


def test_maturity_month_end_and_leap_dates():
    assert maturity(date(2024, 2, 29), 12) == date(2025, 2, 28)
    assert maturity(date(2026, 1, 31), 3) == date(2026, 4, 30)
    assert maturity(date(2026, 12, 3), 24) == date(2028, 12, 3)


def test_bank_is_selected_from_accounts_and_principal_is_not_counted_twice(term):
    client, sessions, headers, uid, _ = term
    with sessions() as db:
        count = db.scalar(select(func.count()).select_from(SyncChange))
    row = create(client, headers)
    assert row["expected_interest"] == 150 and row["expected_total"] == 10150
    assert row["bank_name"] == "招商银行" and row["maturity_date"] == "2025-01-01"
    response = client.get(ROOT, headers=headers).json()
    account = next(a for a in response["accounts"] if a["id"] == "bank")
    assert account["balance"] == 20000 and account["term_principal"] == 10000 and account["cash_balance"] == 10000
    assert create(client, headers)["id"] == row["id"]
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(SyncChange)) == count
        assert db.get(UserAccountProjection, (uid, "bank")).initial_balance == 19950


def test_renewal_rolls_actual_interest_and_topup_once_with_new_rate_and_term(term):
    client, _, headers, _, _ = term
    row = create(client, headers)
    body = {"request_id": "renew", "revision": 1, "title": "续存", "start_date": "2025-01-01",
            "annual_rate": "2", "term_months": 24, "actual_interest": "150", "roll_interest": "150",
            "top_up": "5000", "interest_in_balance_confirmed": True}
    url = ROOT + f"/{row['id']}/renew"
    response = client.post(url, headers=headers, json=body)
    assert response.status_code == 200, response.text
    new = response.json()
    assert new["principal"] == 15150 and new["parent_id"] == row["id"]
    assert new["maturity_date"] == "2027-01-01" and new["expected_interest"] == 606
    assert client.post(url, headers=headers, json=body).json()["id"] == new["id"]
    assert client.post(url, headers=headers, json={**body, "annual_rate": "3"}).status_code == 409
    assert client.post(url, headers=headers, json={**body, "request_id": "again"}).status_code == 409
    result = client.get(ROOT, headers=headers).json()
    assert len(result["items"]) == 2
    account = next(a for a in result["accounts"] if a["id"] == "bank")
    assert account["balance"] == 20000 and account["term_principal"] == 15150 and account["cash_balance"] == 4850
    events = client.get(ROOT + f"/{row['id']}/events", headers=headers).json()
    assert {e["action"] for e in events} == {"create", "renew"}


def test_quota_dates_revision_and_interest_confirmation_are_enforced(term):
    client, _, headers, _, _ = term
    row = create(client, headers)
    assert client.post(ROOT, headers=headers, json=draft("over", principal="10000.01")).status_code == 409
    assert client.post(ROOT, headers=headers, json=draft("bad-date", maturity_date="2023-01-01")).status_code == 422
    assert client.post(ROOT, headers=headers, json=draft("future", start_date="2099-01-01")).status_code == 422
    renew = {"request_id": "renew", "revision": 1, "title": "续存", "start_date": "2025-01-01",
             "annual_rate": "2", "term_months": 12, "actual_interest": "100", "roll_interest": "150"}
    assert client.post(ROOT + f"/{row['id']}/renew", headers=headers, json=renew).status_code == 422
    assert client.post(ROOT + f"/{row['id']}/renew", headers=headers, json={**renew, "roll_interest": "100"}).status_code == 422
    update = {**draft("edit", principal="12000", interest_override="222.22"), "revision": 1}
    edited = client.put(ROOT + f"/{row['id']}", headers=headers, json=update)
    assert edited.status_code == 200, edited.text
    assert edited.json()["expected_interest"] == 222.22
    assert client.put(ROOT + f"/{row['id']}", headers=headers, json={**update, "request_id": "stale"}).status_code == 409


def test_early_withdrawal_and_cancel_keep_account_and_audit_history(term):
    client, sessions, headers, _, _ = term
    row = create(client, headers, start_date=date.today().isoformat())
    url = ROOT + f"/{row['id']}/close"
    body = {"request_id": "close", "revision": 1, "action": "withdraw"}
    assert client.post(url, headers=headers, json=body).status_code == 409
    response = client.post(url, headers=headers, json={**body, "action": "early_withdraw"})
    assert response.status_code == 200, response.text
    result = client.get(ROOT, headers=headers).json()
    assert result["items"][0]["status"] == "early_withdrawn"
    account = next(a for a in result["accounts"] if a["id"] == "bank")
    assert account["cash_balance"] == 20000 and account["balance"] == 20000
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(TermDepositEvent)) == 2


def test_other_users_cannot_access_or_mutate_deposits_and_missing_account_is_flagged(term):
    client, sessions, headers, uid, _ = term
    row = create(client, headers)
    _register(client, "term-other@example.com")
    other = {"Authorization": "Bearer " + _login_web(client, "term-other@example.com")["access_token"]}
    assert client.get(ROOT, headers=other).json()["items"] == []
    assert client.get(ROOT + f"/{row['id']}/events", headers=other).status_code == 404
    assert client.post(ROOT + f"/{row['id']}/close", headers=other,
                       json={"request_id": "bad", "revision": 1, "action": "cancel"}).status_code == 404
    with sessions() as db:
        db.delete(db.get(UserAccountProjection, (uid, "bank")))
        db.commit()
    assert client.get(ROOT, headers=headers).json()["items"][0]["review_required"]
    assert client.post(ROOT + f"/{row['id']}/close", headers=headers,
                       json={"request_id": "cancel", "revision": 1, "action": "cancel"}).status_code == 200


def test_concurrent_principal_reservations_do_not_exceed_balance(term):
    client, sessions, headers, _, _ = term
    if sessions.kw["bind"].dialect.name != "postgresql":
        pytest.skip("Concurrent connections require the isolated PostgreSQL fixture")
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = [pool.submit(client.post, ROOT, headers=headers, json=draft(key, principal="15000")) for key in ["one", "two"]]
        assert sorted(job.result().status_code for job in jobs) == [200, 409]


def test_account_currency_changes_never_mix_old_principal_with_new_currency(term):
    client, sessions, headers, uid, _ = term
    row = create(client, headers)
    with sessions() as db:
        db.get(UserAccountProjection, (uid, "bank")).currency = "USD"
        db.commit()
    result = client.get(ROOT, headers=headers).json()
    assert result["items"][0]["review_required"]
    account = next(a for a in result["accounts"] if a["id"] == "bank")
    assert account["cash_balance"] is None and account["term_principal"] == 0
    assert client.post(ROOT, headers=headers, json=draft("changed-currency")).status_code == 409
    assert client.post(ROOT + f"/{row['id']}/close", headers=headers,
                       json={"request_id": "cancel", "revision": 1, "action": "cancel"}).status_code == 200
    assert next(a for a in client.get(ROOT, headers=headers).json()["accounts"] if a["id"] == "bank")["cash_balance"] is not None


def renewal(**extra):
    return {"request_id": "auto-renew", "revision": 1, "title": "自动续存", "start_date": "2025-01-01",
            "annual_rate": "2", "term_months": 12, "actual_interest": "150", "roll_interest": "150",
            "ledger_id": "finance", "interest_date": "2025-01-01", **extra}


def test_interest_income_is_atomic_syncable_and_posted_once_before_renewal_capacity(term, monkeypatch):
    client, sessions, headers, uid, lid = term
    notified = []

    async def broadcast(**kwargs):
        with sessions() as db:
            assert db.scalar(select(func.count()).select_from(TermDeposit)) == 2
            assert db.scalar(select(func.count()).select_from(TermDepositEvent)) == 2
            assert db.scalar(select(func.count()).select_from(SyncChange)) == 1
        notified.append(kwargs["payload"])

    monkeypatch.setattr("src.websocket_manager.broadcast_to_ledger", broadcast)
    row = create(client, headers, principal="20000")
    with sessions() as db:
        db.add(UserCategoryProjection(user_id=uid, sync_id="interest", name="利息", kind="income"))
        db.commit()
    body = renewal(interest_category_id="interest")
    url = ROOT + f"/{row['id']}/renew"
    response = client.post(url, headers=headers, json=body)
    assert response.status_code == 200, response.text
    assert response.json()["principal"] == 20150
    assert client.post(url, headers=headers, json=body).json() == response.json()
    assert len(notified) == 1 and notified[0]["type"] == "sync_change"
    result = client.get(ROOT, headers=headers).json()
    account = next(a for a in result["accounts"] if a["id"] == "bank")
    assert account["balance"] == 20150 and account["cash_balance"] == 0
    with sessions() as db:
        changes = list(db.scalars(select(SyncChange).where(SyncChange.updated_by_device_id == "sean-term-interest")))
        assert len(changes) == 1
        tx = db.get(ReadTxProjection, (lid, changes[0].entity_sync_id))
        assert tx.tx_type == "income" and float(tx.amount) == 150 and tx.account_sync_id == "bank"
        assert tx.category_sync_id == "interest" and float(tx.native_amount) == 150
        assert db.get(UserAccountProjection, (uid, "bank")).initial_balance == 19950
        tx_id = tx.sync_id
    pulled = client.get("/api/v1/sync/pull?since=0", headers=headers).json()["changes"]
    assert any(change["entity_sync_id"] == tx_id and change["entity_type"] == "transaction" for change in pulled)
    history = client.get(ROOT + f"/{row['id']}/events", headers=headers).json()
    assert next(e for e in history if e["action"] == "renew")["payload"]["interest_income"]["transaction_id"] == tx_id


@pytest.mark.parametrize("early", [False, True])
def test_withdrawal_automatically_posts_only_actual_interest(term, early):
    client, sessions, headers, _, _ = term
    row = create(client, headers, start_date=date.today().isoformat() if early else "2024-01-01")
    body = {"request_id": "withdraw-income", "revision": 1, "action": "early_withdraw" if early else "withdraw",
            "actual_interest": "12.34", "ledger_id": "finance"}
    url = ROOT + f"/{row['id']}/close"
    response = client.post(url, headers=headers, json=body)
    assert response.status_code == 200, response.text
    assert client.post(url, headers=headers, json=body).status_code == 200
    account = next(a for a in client.get(ROOT, headers=headers).json()["accounts"] if a["id"] == "bank")
    assert account["balance"] == 20012.34 and account["cash_balance"] == 20012.34
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(SyncChange).where(
            SyncChange.updated_by_device_id == "sean-term-interest")) == 1


def test_failed_renewal_rolls_back_interest_transaction_and_keeps_old_deposit(term, monkeypatch):
    client, sessions, headers, _, _ = term

    async def unexpected_broadcast(**kwargs):
        pytest.fail("Failed settlement must not broadcast uncommitted changes")

    monkeypatch.setattr("src.websocket_manager.broadcast_to_ledger", unexpected_broadcast)
    row = create(client, headers, principal="20000")
    response = client.post(ROOT + f"/{row['id']}/renew", headers=headers, json=renewal(top_up="0.01"))
    assert response.status_code == 409, response.text
    result = client.get(ROOT, headers=headers).json()
    assert len(result["items"]) == 1 and result["items"][0]["status"] == "active"
    assert next(a for a in result["accounts"] if a["id"] == "bank")["balance"] == 20000
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(SyncChange).where(
            SyncChange.updated_by_device_id == "sean-term-interest")) == 0
        assert db.scalar(select(func.count()).select_from(TermDepositEvent)) == 1


def test_already_recorded_mode_does_not_post_interest_again(term):
    client, sessions, headers, _, _ = term
    row = create(client, headers)
    response = client.post(ROOT + f"/{row['id']}/renew", headers=headers,
                           json=renewal(interest_action="already_recorded", ledger_id=None))
    assert response.status_code == 200, response.text
    assert next(a for a in client.get(ROOT, headers=headers).json()["accounts"] if a["id"] == "bank")["balance"] == 20000
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(SyncChange).where(
            SyncChange.updated_by_device_id == "sean-term-interest")) == 0


def test_auto_interest_validates_ledger_category_date_and_foreign_conversion(term):
    client, sessions, headers, uid, lid = term
    row = create(client, headers)
    url = ROOT + f"/{row['id']}/renew"
    for extra, code in [({"ledger_id": "missing"}, 404), ({"interest_category_id": "missing"}, 422),
                        ({"interest_date": "2099-01-01"}, 422), ({"interest_date": "2023-01-01"}, 422)]:
        assert client.post(url, headers=headers, json=renewal(**extra)).status_code == code
    with sessions() as db:
        db.get(Ledger, lid).currency = "USD"
        db.commit()
    assert client.post(url, headers=headers, json=renewal()).status_code == 422
    response = client.post(url, headers=headers, json=renewal(interest_native_amount="21.23"))
    assert response.status_code == 200, response.text
    with sessions() as db:
        tx = db.scalar(select(ReadTxProjection).where(ReadTxProjection.note.like("定期利息%")))
        assert tx.currency_code == "CNY" and float(tx.amount) == 150 and float(tx.native_amount) == 21.23


def test_concurrent_renewals_only_generate_one_interest_income(term):
    client, sessions, headers, _, _ = term
    if sessions.kw["bind"].dialect.name != "postgresql":
        pytest.skip("Concurrent connections require the isolated PostgreSQL fixture")
    row = create(client, headers)
    url = ROOT + f"/{row['id']}/renew"
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = [pool.submit(client.post, url, headers=headers, json=renewal(request_id=key)) for key in ["one", "two"]]
        assert sorted(job.result().status_code for job in jobs) == [200, 409]
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(SyncChange).where(
            SyncChange.updated_by_device_id == "sean-term-interest")) == 1


def test_auto_interest_cannot_use_another_owners_ledger_even_as_editor(term):
    client, sessions, headers, uid, _ = term
    row = create(client, headers)
    other_uid = _register(client, "interest-owner@example.com")["user"]["id"]
    with sessions() as db:
        ledger = Ledger(user_id=other_uid, external_id="others-ledger", currency="CNY")
        db.add(ledger)
        db.flush()
        db.add_all([LedgerMember(ledger_id=ledger.id, user_id=other_uid, role="owner"),
                    LedgerMember(ledger_id=ledger.id, user_id=uid, role="editor")])
        db.commit()
    response = client.post(ROOT + f"/{row['id']}/renew", headers=headers, json=renewal(ledger_id="others-ledger"))
    assert response.status_code == 404
    assert client.get(ROOT, headers=headers).json()["items"][0]["status"] == "active"


def test_balance_capacity_and_warnings_round_to_cents(term):
    client, sessions, headers, uid, _ = term
    with sessions() as db:
        db.get(UserAccountProjection, (uid, "bank")).initial_balance = -49.7
        db.commit()
    row = create(client, headers, principal="0.30")
    result = client.get(ROOT, headers=headers).json()
    account = next(a for a in result["accounts"] if a["id"] == "bank")
    assert account["balance"] == 0.3 and account["cash_balance"] == 0
    assert not result["items"][0]["review_required"]
    assert client.post(ROOT, headers=headers, json=draft("over-cent", principal="0.01")).status_code == 409
    assert client.put(ROOT + f"/{row['id']}", headers=headers,
                      json={**draft("edit-cent", principal="0.30"), "revision": 1}).status_code == 200


def test_deposit_with_insufficient_account_balance_can_be_corrected_without_changing_account(term):
    client, sessions, headers, uid, _ = term
    row = create(client, headers)
    with sessions() as db:
        db.get(UserAccountProjection, (uid, "bank")).initial_balance = 7950
        db.commit()
    assert client.get(ROOT, headers=headers).json()["items"][0]["review_required"]
    response = client.put(ROOT + f"/{row['id']}", headers=headers,
                          json={**draft("correct", principal="7000"), "revision": 1})
    assert response.status_code == 200, response.text
    data = client.get(ROOT, headers=headers).json()
    assert not data["items"][0]["review_required"]
    account = next(a for a in data["accounts"] if a["id"] == "bank")
    assert account["balance"] == 8000 and account["cash_balance"] == 1000
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 0


def test_custom_maturity_requires_bank_interest_for_create_edit_and_renewal(term):
    client, sessions, headers, _, _ = term
    custom = draft("custom", term_months=3, maturity_date="2025-01-01")
    assert client.post(ROOT, headers=headers, json=custom).status_code == 422
    row = create(client, headers, term_months=3, maturity_date="2025-01-01", interest_override="150")
    assert row["expected_interest"] == 150 and row["expected_total"] == 10150
    assert client.put(ROOT + f"/{row['id']}", headers=headers,
                      json={**custom, "request_id": "custom-edit", "revision": 1}).status_code == 422
    renew = renewal(term_months=3, maturity_date="2026-01-01")
    assert client.post(ROOT + f"/{row['id']}/renew", headers=headers, json=renew).status_code == 422
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 0
        assert db.scalar(select(func.count()).select_from(TermDepositEvent)) == 1
    response = client.post(ROOT + f"/{row['id']}/renew", headers=headers, json={**renew, "interest_override": "0"})
    assert response.status_code == 200 and response.json()["expected_interest"] == 0


def test_legacy_maturity_mismatch_shows_unconfirmed_interest_until_corrected(term):
    client, sessions, headers, _, _ = term
    row = create(client, headers)
    with sessions() as db:
        db.get(TermDeposit, row["id"]).term_months = 3
        db.commit()
    item = client.get(ROOT, headers=headers).json()["items"][0]
    assert item["interest_confirmation_required"] and item["review_required"]
    assert item["expected_interest"] is None and item["expected_total"] is None
    fixed = client.put(ROOT + f"/{row['id']}", headers=headers,
                       json={**draft("restore-term"), "revision": 1})
    assert fixed.status_code == 200 and fixed.json()["expected_interest"] == 150


def interest_event(client, headers, deposit_id):
    return next(e for e in client.get(ROOT + f"/{deposit_id}/events", headers=headers).json() if e["action"] == "renew")


@pytest.mark.parametrize("patch", [
    {"amount": 125}, {"tx_type": "expense"}, {"account_id": "cash", "account_name": "现金"},
    {"happened_at": "2025-01-02T12:00:00+08:00"}, {"currency_code": "USD", "native_amount": 150},
    {"native_amount": 149},
])
def test_interest_review_detects_modified_income_on_both_renewal_records(term, patch):
    client, sessions, headers, _, _ = term
    row = create(client, headers)
    new = client.post(ROOT + f"/{row['id']}/renew", headers=headers, json=renewal()).json()
    original = interest_event(client, headers, row["id"])
    assert original["interest_review"]["status"] == "matched"
    tx_id = original["payload"]["interest_income"]["transaction_id"]
    response = client.patch(f"/api/v1/write/ledgers/finance/transactions/{tx_id}", headers=headers,
                            json={"base_change_id": 0, **patch})
    assert response.status_code == 200, response.text
    reviewed = interest_event(client, headers, row["id"])
    assert reviewed["interest_review"]["status"] == "modified"
    assert reviewed["payload"] == original["payload"]
    items = {i["id"]: i for i in client.get(ROOT, headers=headers).json()["items"]}
    assert items[row["id"]]["income_review_required"] and items[new["id"]]["income_review_required"]
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(TermDepositEvent)) == 2
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 2


def test_interest_review_detects_deletion_and_never_reposts_income(term):
    client, sessions, headers, _, _ = term
    row = create(client, headers)
    assert client.post(ROOT + f"/{row['id']}/renew", headers=headers, json=renewal()).status_code == 200
    original = interest_event(client, headers, row["id"])
    tx_id = original["payload"]["interest_income"]["transaction_id"]
    response = client.request("DELETE", f"/api/v1/write/ledgers/finance/transactions/{tx_id}",
                              headers=headers, json={"base_change_id": 0})
    assert response.status_code == 200
    assert interest_event(client, headers, row["id"])["interest_review"]["status"] == "deleted"
    assert client.get(ROOT, headers=headers).json()["items"][0]["review_required"]
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 2
        assert db.scalar(select(func.count()).select_from(TermDepositEvent)) == 2


def test_interest_review_handles_deleted_ledgers_and_legacy_receipts(term):
    client, sessions, headers, _, _ = term
    row = create(client, headers)
    assert client.post(ROOT + f"/{row['id']}/renew", headers=headers, json=renewal()).status_code == 200
    original = interest_event(client, headers, row["id"])
    with sessions() as db:
        event = db.get(TermDepositEvent, original["id"])
        payload = dict(event.payload)
        payload["interest_income"] = {key: value for key, value in payload["interest_income"].items()
                                      if key not in {"timezone", "native_amount", "category_id"}}
        event.payload = payload
        db.commit()
    assert interest_event(client, headers, row["id"])["interest_review"]["status"] == "matched"
    response = client.delete("/api/v1/write/ledgers/finance", headers=headers)
    assert response.status_code == 200, response.text
    assert interest_event(client, headers, row["id"])["interest_review"]["status"] == "unavailable"
