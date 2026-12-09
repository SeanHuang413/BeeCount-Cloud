from datetime import datetime, timezone
from decimal import Decimal

import pytest
from sqlalchemy import func, select
from test_category_delete_validation import _login_web, _register
from test_sean_finance import finance  # noqa: F401
from test_sean_investments import ROOT, buy, instrument, investment, link, trade  # noqa: F401

from src.models import SyncChange, User
from src.sean_finance.locking import lock_user
from src.sean_investment.history import capture
from src.sean_investment.models import InvestmentCapture, InvestmentPosition


def price_body(pid, revision=1, **extra):
    return {"request_id": "prices", "items": [{"position_id": pid, "revision": revision,
            "current_price": "15", "price_date": "2026-02-01", **extra}]}


def test_batch_prices_replay_revision_validation_and_isolation(investment):  # noqa: F811
    client, sessions, headers, _, _ = investment
    linked = link(client, headers)
    pid = buy(client, headers, linked["id"])["position_id"]
    body = price_body(pid)
    first = client.put(ROOT + "/prices", headers=headers, json=body)
    assert first.status_code == 200, first.text
    assert client.put(ROOT + "/prices", headers=headers, json=body).json() == first.json()
    assert client.put(ROOT + "/prices", headers=headers, json={**body, "request_id": "stale"}).status_code == 409
    assert client.put(ROOT + "/prices", headers=headers, json=price_body(pid, 2, current_price="-1")).status_code == 422
    assert client.put(ROOT + "/prices", headers=headers, json={"request_id": "dup", "items": body["items"] * 2}).status_code == 422
    _register(client, "investment-other@example.com")
    other = {"Authorization": "Bearer " + _login_web(client, "investment-other@example.com")["access_token"]}
    assert client.put(ROOT + "/prices", headers=other, json=price_body(pid, 2)).status_code == 404
    with sessions() as db:
        assert db.get(InvestmentPosition, pid).current_price == Decimal("15")
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 0


def test_batch_prices_roll_back_earlier_updates_when_later_item_fails(investment):  # noqa: F811
    client, sessions, headers, _, _ = investment
    linked = link(client, headers)
    pid = buy(client, headers, linked["id"])["position_id"]
    body = price_body(pid)
    body["items"].append({**body["items"][0], "position_id": "missing"})
    assert client.put(ROOT + "/prices", headers=headers, json=body).status_code == 404
    with sessions() as db:
        row = db.get(InvestmentPosition, pid)
        assert row.current_price == Decimal("12") and row.revision == 1


@pytest.mark.parametrize("action,quantity,expected", [("bonus", "20", 120), ("split", "200", 200), ("split", "10", 10)])
def test_share_changes_preserve_cost_and_cash(investment, action, quantity, expected):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    pid = buy(client, headers, linked["id"])["position_id"]
    response = trade(client, headers, pid, action=action, quantity=quantity, unit_price="0", fee="0")
    assert response.status_code == 200, response.text
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["quantity"] == expected and row["holding_cost"] == 1005
    assert row["current_price"] is None and row["market_value"] is None
    assert row["buy_outflow"] == 1005 and row["realized_gain"] == 0
    assert trade(client, headers, pid, request_id="oversell", quantity=str(expected + 1)).status_code == 409
    assert trade(client, headers, pid, request_id="sell-all", quantity=str(expected)).status_code == 200
    assert client.get(ROOT, headers=headers).json()["positions"][0]["holding_cost"] == 0


def test_share_change_keeps_later_price_but_rejects_cash_fields(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    pid = buy(client, headers, linked["id"], new_position=instrument(linked["id"], price_date="2026-02-01"))["position_id"]
    assert trade(client, headers, pid, action="bonus", quantity="10", unit_price="0", fee="1").status_code == 422
    response = trade(client, headers, pid, action="split", quantity="200", unit_price="0", fee="0")
    assert response.status_code == 200
    assert client.get(ROOT, headers=headers).json()["positions"][0]["current_price"] == 12


def test_prices_before_latest_share_adjustment_are_rejected_in_both_edit_paths(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    pid = buy(client, headers, linked["id"])["position_id"]
    assert trade(client, headers, pid, action="split", quantity="200", unit_price="0", fee="0").status_code == 200
    bad = price_body(pid, 2, price_date="2026-01-19")
    assert client.put(ROOT + "/prices", headers=headers, json=bad).status_code == 422
    fields = instrument(linked["id"], price_date="2026-01-19")
    assert client.put(ROOT + f"/positions/{pid}", headers=headers,
                      json={**fields, "revision": 2, "request_id": "pre-adjustment"}).status_code == 422
    good = price_body(pid, 2, price_date="2026-01-20")
    assert client.put(ROOT + "/prices", headers=headers, json=good).status_code == 200


def test_edit_or_delete_split_cannot_break_later_sales(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    pid = buy(client, headers, linked["id"])["position_id"]
    split = trade(client, headers, pid, request_id="split", action="split", quantity="200", unit_price="0", fee="0").json()
    assert trade(client, headers, pid, request_id="later-sale", happened_at="2026-01-21T00:00:00Z", quantity="150").status_code == 200
    assert client.request("DELETE", ROOT + f"/trades/{split['id']}", headers=headers,
                          json={"request_id": "remove-split", "revision": 1}).status_code == 409
    body = {"request_id": "shrink-split", "revision": 1, "position_id": pid, "action": "split",
            "happened_at": split["happened_at"], "quantity": "120"}
    assert client.put(ROOT + f"/trades/{split['id']}", headers=headers, json=body).status_code == 409
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["quantity"] == 50 and row["holding_cost"] == 251.25


def test_monthly_capture_window_keeps_latest_month_and_does_not_fill_missing_months(investment, monkeypatch):  # noqa: F811
    client, sessions, headers, uid, _ = investment
    linked = link(client, headers)
    buy(client, headers, linked["id"])
    with sessions() as db:
        user = db.get(User, uid)
        lock_user(db, user)
        for month in [1, 6, 10, 12]:
            at = datetime(2026, month, 20, 2, tzinfo=timezone.utc)
            capture(db, user, f"test:{month}", at)
        db.commit()
    monkeypatch.setattr("src.sean_investment.service.now", lambda: datetime(2026, 12, 25, 2, tzinfo=timezone.utc))
    assert [r["month"] for r in client.get(ROOT + "/captures?months=3", headers=headers).json()["items"]] == ["2026-10", "2026-12"]
    assert [r["month"] for r in client.get(ROOT + "/captures?months=6", headers=headers).json()["items"]] == ["2026-10", "2026-12"]
    assert len(client.get(ROOT + "/captures?months=12", headers=headers).json()["items"]) == 4


def test_reinvestment_counts_dividend_once_and_spends_no_cash(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    pid = buy(client, headers, linked["id"])["position_id"]
    client.put(ROOT + f"/accounts/{linked['id']}/cash-basis", headers=headers,
               json={"request_id": "basis", "revision": 1, "amount": "100", "as_of": "2026-01-15T00:00:00Z"})
    baseline_cash = client.get(ROOT, headers=headers).json()["accounts"][0]["cash"]
    response = trade(client, headers, pid, action="reinvest", quantity="10", unit_price="0", cash_amount="102", fee="2")
    assert response.status_code == 200, response.text
    data = client.get(ROOT, headers=headers).json()
    row = data["positions"][0]
    assert row["quantity"] == 110 and row["holding_cost"] == 1105 and row["dividends"] == 100
    assert row["total_gain"] == 315 and data["accounts"][0]["cash"] == baseline_cash
    assert client.request("DELETE", ROOT + "/trades/" + response.json()["id"], headers=headers,
                          json={"request_id": "undo", "revision": 1}).status_code == 200
    assert client.get(ROOT, headers=headers).json()["positions"][0]["holding_cost"] == 1005


def test_rights_use_purchase_cost_and_special_events_require_prior_holdings(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    pid = buy(client, headers, linked["id"])["position_id"]
    for action in ["bonus", "split", "reinvest"]:
        response = trade(client, headers, pid, request_id=action, action=action, happened_at="2026-01-01T00:00:00Z",
                         quantity="10", unit_price="0", fee="0", cash_amount="100" if action == "reinvest" else "0")
        assert response.status_code == 409, response.text
    assert trade(client, headers, pid, action="rights", quantity="10", unit_price="5", fee="1").status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["quantity"] == 110 and row["holding_cost"] == 1056 and row["buy_outflow"] == 1056


def test_capture_is_immutable_idempotent_monthly_and_user_private(investment, monkeypatch):  # noqa: F811
    client, sessions, headers, uid, _ = investment
    linked = link(client, headers)
    pid = buy(client, headers, linked["id"])["position_id"]
    at = datetime(2026, 2, 1, 2, tzinfo=timezone.utc)
    monkeypatch.setattr("src.sean_investment.service.now", lambda: at)
    first = client.post(ROOT + "/captures", headers=headers, json={"request_id": "capture"})
    assert first.status_code == 200, first.text
    saved = first.json()
    assert client.post(ROOT + "/captures", headers=headers, json={"request_id": "capture"}).json() == saved
    assert client.put(ROOT + "/prices", headers=headers, json=price_body(pid)).status_code == 200
    monkeypatch.setattr("src.sean_investment.service.now", lambda: datetime(2026, 2, 2, 2, tzinfo=timezone.utc))
    latest = client.post(ROOT + "/captures", headers=headers, json={"request_id": "later"}).json()
    assert client.get(ROOT + "/captures", headers=headers).json()["items"] == [latest]
    with sessions() as db:
        assert db.get(InvestmentCapture, saved["id"]).payload["positions"][0]["current_price"] == 12
        user = db.get(User, uid)
        lock_user(db, user)
        key = "enabled:2026-02"
        assert capture(db, user, key).id == capture(db, user, key).id
        db.commit()
    _register(client, "capture-other@example.com")
    other = {"Authorization": "Bearer " + _login_web(client, "capture-other@example.com")["access_token"]}
    assert client.get(ROOT + "/captures", headers=other).json()["items"] == []
    assert client.post(ROOT + "/captures", headers=other, json={"request_id": "empty"}).status_code == 409
