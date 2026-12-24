from copy import deepcopy

import pytest
from sqlalchemy import delete, func, select
from test_category_delete_validation import _login_web, _register
from test_sean_finance import finance  # noqa: F401
from test_sean_investments import buy, investment, link  # noqa: F401
from test_sean_term_deposits import create, term  # noqa: F401

from src.models import Ledger, LedgerMember, SyncChange, UserAccountProjection
from src.sean_finance.models import TermDeposit
from src.sean_finance.transfer import TABLES
from src.sean_investment.models import InvestmentPosition

ROOT = "/api/v1/sean-finance/record-transfer/"


def clear(db, domain):
    for model in reversed(TABLES[domain]):
        db.execute(delete(model))
    db.commit()


@pytest.mark.parametrize("domain,fixture", [("term", "term"), ("investment", "investment")])
def test_roundtrip_preview_replay_and_unchanged_official_data(request, domain, fixture):
    client, sessions, headers, uid, _ = request.getfixturevalue(fixture)
    if domain == "term":
        create(client, headers)
    else:
        buy(client, headers, link(client, headers)["id"])
    response = client.get(ROOT + domain, headers=headers)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    archive = response.json()
    with sessions() as db:
        balance = db.get(UserAccountProjection, (uid, "bank")).initial_balance
        sync_count = db.scalar(select(func.count()).select_from(SyncChange))
        clear(db, domain)
    preview = client.post(ROOT + domain, headers=headers, json=archive)
    assert preview.status_code == 200, preview.text
    assert preview.json()["inserted"] > 0 and not preview.json()["applied"]
    model = TermDeposit if domain == "term" else InvestmentPosition
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(model)) == 0
    applied = client.post(ROOT + domain + "?apply=true", headers=headers, json=archive)
    assert applied.status_code == 200, applied.text
    repeated = client.post(ROOT + domain + "?apply=true", headers=headers, json=archive)
    assert repeated.status_code == 200, repeated.text
    assert repeated.json()["inserted"] == 0
    assert repeated.json()["skipped"] == applied.json()["inserted"]
    exported = client.get(ROOT + domain, headers=headers).json()
    assert exported["records"] == archive["records"]
    with sessions() as db:
        assert db.get(UserAccountProjection, (uid, "bank")).initial_balance == balance
        assert db.scalar(select(func.count()).select_from(SyncChange)) == sync_count


def test_conflict_is_atomic_and_wrong_domain_rejected(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    create(client, headers)
    archive = client.get(ROOT + "term", headers=headers).json()
    changed = deepcopy(archive)
    changed["records"]["sean_term_deposits"][0]["principal"] = "20000"
    assert client.post(ROOT + "term?apply=true", headers=headers, json=changed).status_code == 409
    assert client.post(ROOT + "investment", headers=headers, json=archive).status_code == 422
    with sessions() as db:
        assert db.scalar(select(TermDeposit.principal)) == 10000


def test_missing_account_and_invalid_reference_roll_back(term):  # noqa: F811
    client, sessions, headers, uid, _ = term
    create(client, headers)
    archive = client.get(ROOT + "term", headers=headers).json()
    with sessions() as db:
        clear(db, "term")
        account = db.get(UserAccountProjection, (uid, "bank"))
        db.delete(account)
        db.commit()
    assert client.post(ROOT + "term?apply=true", headers=headers, json=archive).status_code == 409
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(TermDeposit)) == 0


def test_invalid_amount_and_unknown_tables_rejected(term):  # noqa: F811
    client, _, headers, _, _ = term
    create(client, headers)
    archive = client.get(ROOT + "term", headers=headers).json()
    archive["records"]["sean_term_deposits"][0]["principal"] = "NaN"
    assert client.post(ROOT + "term", headers=headers, json=archive).status_code == 422
    archive["records"]["users"] = []
    assert client.post(ROOT + "term", headers=headers, json=archive).status_code == 422
    assert client.get(ROOT + "term").status_code == 401


def test_new_server_user_and_changed_account_id(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    create(client, headers)
    archive = client.get(ROOT + "term", headers=headers).json()
    with sessions() as db:
        clear(db, "term")
    registered = _register(client, "migration-target@example.com")
    uid = registered["user"]["id"]
    target = {"Authorization": "Bearer " + _login_web(client, "migration-target@example.com")["access_token"]}
    with sessions() as db:
        ledger = Ledger(user_id=uid, external_id="finance", currency="CNY")
        db.add(ledger)
        db.flush()
        db.add(LedgerMember(ledger_id=ledger.id, user_id=uid, role="owner"))
        db.add(UserAccountProjection(user_id=uid, sync_id="new-bank", name="银行", currency="CNY", initial_balance=20000))
        db.commit()
    imported = client.post(ROOT + "term?apply=true", headers=target, json=archive)
    assert imported.status_code == 200, imported.text
    with sessions() as db:
        row = db.scalar(select(TermDeposit))
        assert row.user_id == uid and row.account_id == "new-bank"
    assert client.get(ROOT + "term", headers=headers).json()["records"]["sean_term_deposits"] == []


def test_foreign_user_record_id_cannot_be_imported(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    create(client, headers)
    archive = client.get(ROOT + "term", headers=headers).json()
    uid = _register(client, "migration-other@example.com")["user"]["id"]
    target = {"Authorization": "Bearer " + _login_web(client, "migration-other@example.com")["access_token"]}
    with sessions() as db:
        ledger = Ledger(user_id=uid, external_id="finance", currency="CNY")
        db.add(ledger)
        db.flush()
        db.add(LedgerMember(ledger_id=ledger.id, user_id=uid, role="owner"))
        db.add(UserAccountProjection(user_id=uid, sync_id="bank", name="银行", currency="CNY", initial_balance=20000))
        db.commit()
    assert client.post(ROOT + "term?apply=true", headers=target, json=archive).status_code == 409


def test_renewal_links_and_event_history_survive_migration(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    row = create(client, headers)
    renewed = client.post(f"/api/v1/sean-finance/term-deposits/{row['id']}/renew", headers=headers, json={
        "request_id": "renew", "revision": 1, "title": "续存", "start_date": "2025-01-01",
        "annual_rate": "2", "term_months": 24, "actual_interest": "150", "roll_interest": "150",
        "top_up": "5000", "interest_in_balance_confirmed": True,
    })
    assert renewed.status_code == 200, renewed.text
    archive = client.get(ROOT + "term", headers=headers).json()
    with sessions() as db:
        clear(db, "term")
    result = client.post(ROOT + "term?apply=true", headers=headers, json=archive)
    assert result.status_code == 200, result.text
    assert client.get(ROOT + "term", headers=headers).json()["records"] == archive["records"]


def test_invalid_child_reference_rolls_back_already_inserted_parent(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    create(client, headers)
    archive = client.get(ROOT + "term", headers=headers).json()
    archive["records"]["sean_term_deposit_events"][0]["deposit_id"] = "missing-parent"
    with sessions() as db:
        clear(db, "term")
    result = client.post(ROOT + "term?apply=true", headers=headers, json=archive)
    assert result.status_code == 422, result.text
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(TermDeposit)) == 0
