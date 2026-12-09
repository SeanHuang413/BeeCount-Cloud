from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import pytest
from sqlalchemy import func, select
from test_category_delete_validation import _login_web, _register
from test_sean_finance import finance  # noqa: F401

from src.models import ReadTxProjection, SyncChange, UserAccountProjection
from src.sean_investment.models import InvestmentOperation, InvestmentPosition, InvestmentTrade

ROOT = "/api/v1/sean-investments"


@pytest.fixture
def investment(finance):  # noqa: F811
    client, sessions, headers, uid, lid = finance
    with sessions() as db:
        account = db.get(UserAccountProjection, (uid, "bank"))
        account.name, account.account_type, account.initial_balance = "证券投资", "investment", 19950
        db.commit()
    return client, sessions, headers, uid, lid


def link(client, headers, account_id="bank", key="link"):
    response = client.post(ROOT + "/accounts", headers=headers, json={"request_id": key, "account_id": account_id})
    assert response.status_code == 200, response.text
    return response.json()


def instrument(link_id, **extra):
    return {"account_link_id": link_id, "name": "示例股票", "code": "DEMO", "kind": "stock", "label": "养老",
            "current_price": "12", "price_date": "2026-01-15", **extra}


def buy(client, headers, link_id, **extra):
    body = {"request_id": "buy", "new_position": instrument(link_id), "action": "buy", "happened_at": "2026-01-10T10:00:00+08:00",
            "quantity": "100", "unit_price": "10", "fee": "5", **extra}
    response = client.post(ROOT + "/trades", headers=headers, json=body)
    assert response.status_code == 200, response.text
    return response.json()


def trade(client, headers, position_id, **extra):
    return client.post(ROOT + "/trades", headers=headers, json={
        "request_id": "sell", "position_id": position_id, "action": "sell", "happened_at": "2026-01-20T10:00:00+08:00",
        "quantity": "50", "unit_price": "30", "fee": "5", **extra,
    })


def test_link_requires_no_initial_cash_or_holdings_and_does_not_duplicate_assets(investment):
    client, sessions, headers, uid, _ = investment
    linked = link(client, headers)
    assert link(client, headers)["id"] == linked["id"]
    assert link(client, headers, key="another-link")["id"] == linked["id"]
    data = client.get(ROOT, headers=headers).json()
    assert data["positions"] == [] and len(data["accounts"]) == 1
    account = data["accounts"][0]
    assert account["recorded_total"] == 20000 and account["cash"] is None and account["calculated_total"] is None
    with sessions() as db:
        assert db.get(UserAccountProjection, (uid, "bank")).initial_balance == 19950
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 0


def test_inline_first_buy_calculates_fee_cost_market_and_profit(investment):
    client, sessions, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    assert buy(client, headers, linked["id"])["id"] == first["id"]
    data = client.get(ROOT, headers=headers).json()
    position = data["positions"][0]
    assert position["quantity"] == 100 and position["holding_cost"] == 1005 and position["average_cost"] == 10.05
    assert position["market_value"] == 1200 and position["unrealized_gain"] == 195 and position["unrealized_percent"] == 19.4
    assert data["accounts"][0]["cash"] is None
    assert data["labels"] == ["养老"]
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(InvestmentTrade)) == 1
        assert db.scalar(select(func.count()).select_from(InvestmentPosition)) == 1
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 0


def test_weighted_average_partial_sales_dividends_fees_and_complete_sale(investment):
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"], new_position=instrument(linked["id"], current_price="30"))
    pid = first["position_id"]
    assert trade(client, headers, pid, request_id="buy2", action="buy", happened_at="2026-01-15T10:00:00+08:00",
                 quantity="100", unit_price="20").status_code == 200
    assert trade(client, headers, pid).status_code == 200
    assert trade(client, headers, pid, request_id="dividend", action="dividend", quantity="0", unit_price="0",
                 cash_amount="100", fee="2").status_code == 200
    assert trade(client, headers, pid, request_id="fee", action="fee", quantity="0", unit_price="0",
                 cash_amount="10", fee="0").status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["quantity"] == 150 and row["holding_cost"] == 2257.5 and row["realized_gain"] == 742.5
    assert row["dividends"] == 98 and row["extra_fees"] == 10 and row["total_gain"] == 3073
    assert trade(client, headers, pid, request_id="sell-rest", quantity="150", happened_at="2026-01-25T10:00:00+08:00").status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["quantity"] == 0 and row["holding_cost"] == 0 and row["average_cost"] is None
    assert row["realized_gain"] == 2980 and row["total_gain"] == 3068


def test_missing_prices_and_fractional_fund_units_are_not_fabricated(investment):
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"], new_position=instrument(linked["id"], kind="fund", current_price=None, price_date=None),
                quantity="0.12345678", unit_price="100", fee="0.01")
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["quantity"] == 0.12345678 and row["holding_cost"] == 12.36
    assert row["market_value"] is None and row["unrealized_gain"] is None and row["unrealized_percent"] is None
    assert trade(client, headers, first["position_id"], quantity="0.12345678", unit_price="110", fee="0.01").status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["quantity"] == 0 and row["holding_cost"] == 0 and row["realized_gain"] == 1.21


def test_sales_without_earlier_buys_roll_back_inline_instrument(investment):
    client, sessions, headers, _, _ = investment
    linked = link(client, headers)
    response = client.post(ROOT + "/trades", headers=headers, json={"request_id": "bad-sell", "new_position": instrument(linked["id"]),
        "action": "sell", "happened_at": "2026-01-01T00:00:00Z", "quantity": "1", "unit_price": "10"})
    assert response.status_code == 409
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(InvestmentPosition)) == 0
        assert db.scalar(select(func.count()).select_from(InvestmentTrade)) == 0
        assert db.scalar(select(func.count()).select_from(InvestmentOperation)) == 1


def test_backdated_sales_and_edits_cannot_make_historical_holdings_negative(investment):
    client, sessions, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    pid = first["position_id"]
    assert trade(client, headers, pid, happened_at="2026-01-01T00:00:00Z").status_code == 409
    sold = trade(client, headers, pid).json()
    changed = client.put(ROOT + f"/trades/{first['id']}", headers=headers, json={"request_id": "shrink", "revision": 1,
        "position_id": pid, "action": "buy", "happened_at": first["happened_at"], "quantity": "1", "unit_price": "10", "fee": "5"})
    assert changed.status_code == 409
    assert client.request("DELETE", ROOT + f"/trades/{first['id']}", headers=headers,
                          json={"request_id": "bad-delete", "revision": 1}).status_code == 409
    removed = client.request("DELETE", ROOT + f"/trades/{sold['id']}", headers=headers,
                             json={"request_id": "delete-sell", "revision": 1})
    assert removed.status_code == 200
    assert client.request("DELETE", ROOT + f"/trades/{sold['id']}", headers=headers,
                          json={"request_id": "delete-sell", "revision": 1}).json() == removed.json()
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["quantity"] == 100 and row["holding_cost"] == 1005
    with sessions() as db:
        assert db.get(InvestmentTrade, first["id"]).revision == 1


def test_cash_is_only_calculated_after_explicit_basis_with_transfers_once(investment):
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    buy(client, headers, linked["id"])
    response = client.put(ROOT + f"/accounts/{linked['id']}/cash-basis", headers=headers,
                           json={"request_id": "cash", "revision": 1, "amount": "19950", "as_of": "2026-01-01T00:00:00Z"})
    assert response.status_code == 200, response.text
    row = client.get(ROOT, headers=headers).json()["accounts"][0]
    assert row["cash"] == 18995 and row["calculated_total"] == 20195 and row["difference"] == 195
    assert row["transfer_in"] == 50 and row["recorded_total"] == 20000
    response = client.put(ROOT + f"/accounts/{linked['id']}/cash-basis", headers=headers,
                           json={"request_id": "cash-later", "revision": 2, "amount": "5000", "as_of": "2026-03-01T00:00:00Z"})
    assert response.status_code == 200
    assert client.get(ROOT, headers=headers).json()["accounts"][0]["cash"] == 5000
    response = client.put(ROOT + f"/accounts/{linked['id']}/cash-basis", headers=headers,
                           json={"request_id": "clear-cash", "revision": 3, "amount": None})
    assert response.status_code == 200
    assert client.get(ROOT, headers=headers).json()["accounts"][0]["cash"] is None


def test_foreign_and_future_transfers_are_not_silently_added_to_cash(investment):
    client, sessions, headers, uid, lid = investment
    linked = link(client, headers)
    with sessions() as db:
        db.add(ReadTxProjection(ledger_id=lid, user_id=uid, sync_id="foreign", tx_type="transfer", amount=20,
                               currency_code="USD", from_account_sync_id="cash", to_account_sync_id="bank",
                               happened_at=datetime(2026, 2, 2, tzinfo=timezone.utc)))
        db.add(ReadTxProjection(ledger_id=lid, user_id=uid, sync_id="future", tx_type="transfer", amount=50,
                               currency_code="CNY", from_account_sync_id="cash", to_account_sync_id="bank",
                               happened_at=datetime(2099, 1, 1, tzinfo=timezone.utc)))
        db.commit()
    client.put(ROOT + f"/accounts/{linked['id']}/cash-basis", headers=headers,
               json={"request_id": "cash", "revision": 1, "amount": "1000", "as_of": "2026-01-01T00:00:00Z"})
    row = client.get(ROOT, headers=headers).json()["accounts"][0]
    assert row["cash"] is None and row["cash_review_required"] and row["ignored_transfers"] == 2
    client.put(ROOT + f"/accounts/{linked['id']}/cash-basis", headers=headers,
               json={"request_id": "after-foreign", "revision": 2, "amount": "1000", "as_of": "2026-03-01T00:00:00Z"})
    row = client.get(ROOT, headers=headers).json()["accounts"][0]
    assert row["cash"] == 1000 and not row["cash_review_required"]


def test_position_revision_duplicates_price_dates_and_tag_canonicalization(investment):
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    pid = first["position_id"]
    assert client.post(ROOT + "/positions", headers=headers, json={"request_id": "duplicate", **instrument(linked["id"], code="demo")}).status_code == 409
    body = {"request_id": "price", "revision": 1, **instrument(linked["id"], current_price="13", label=" 长期投资 ")}
    response = client.put(ROOT + f"/positions/{pid}", headers=headers, json=body)
    assert response.status_code == 200 and response.json()["label"] == "长期投资"
    assert client.put(ROOT + f"/positions/{pid}", headers=headers, json={**body, "request_id": "stale"}).status_code == 409
    assert client.put(ROOT + f"/positions/{pid}", headers=headers,
                      json={**body, "request_id": "future-price", "revision": 2, "price_date": "2099-01-01"}).status_code == 422
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["market_value"] == 1300 and row["unrealized_gain"] == 295


def test_user_isolation_missing_source_and_changed_currency(investment):
    client, sessions, headers, uid, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    _register(client, "investment-other@example.com")
    other = {"Authorization": "Bearer " + _login_web(client, "investment-other@example.com")["access_token"]}
    assert client.get(ROOT, headers=other).json()["accounts"] == []
    assert client.get(ROOT + "/trades", headers=other, params={"position_id": first["position_id"]}).status_code == 404
    assert trade(client, other, first["position_id"]).status_code == 404
    assert client.request("DELETE", ROOT + f"/trades/{first['id']}", headers=other,
                          json={"request_id": "delete", "revision": 1}).status_code == 404
    with sessions() as db:
        db.get(UserAccountProjection, (uid, "bank")).currency = "USD"
        db.commit()
    row = client.get(ROOT, headers=headers).json()["accounts"][0]
    assert row["review_required"] and row["cash"] is None and row["recorded_total"] is None
    assert trade(client, headers, first["position_id"]).status_code == 409


def test_transaction_pagination_and_tag_filters_are_applied_before_count(investment):
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    buy(client, headers, linked["id"], request_id="other-buy", new_position=instrument(linked["id"], code="OTHER", name="另一品种", label="短线"))
    assert trade(client, headers, first["position_id"]).status_code == 200
    page = client.get(ROOT + "/trades", headers=headers, params={"label": "养老", "limit": 1}).json()
    assert page["total"] == 2 and len(page["items"]) == 1 and page["items"][0]["action"] == "sell"
    page = client.get(ROOT + "/trades", headers=headers, params={"label": "养老", "limit": 1, "offset": 1}).json()
    assert page["items"][0]["action"] == "buy"


def test_kind_filter_combines_with_account_label_dates_and_pagination(investment):
    client, sessions, headers, uid, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    assert trade(client, headers, first["position_id"]).status_code == 200
    for kind in ["etf", "fund", "bond", "other"]:
        buy(client, headers, linked["id"], request_id=kind,
            new_position=instrument(linked["id"], code=kind, kind=kind))
    buy(client, headers, linked["id"], request_id="different-label",
        new_position=instrument(linked["id"], code="SHORT", label="短线"))
    with sessions() as db:
        db.add(UserAccountProjection(user_id=uid, sync_id="second", name="另一证券", currency="CNY", account_type="investment"))
        db.commit()
    second = link(client, headers, account_id="second", key="second-link")
    buy(client, headers, second["id"], request_id="second-buy", new_position=instrument(second["id"]))
    params = {"kind": "stock", "account_link_id": linked["id"], "label": "养老", "limit": 1}
    page = client.get(ROOT + "/trades", headers=headers, params=params).json()
    assert page["total"] == 2 and len(page["items"]) == 1 and page["items"][0]["action"] == "sell"
    page = client.get(ROOT + "/trades", headers=headers, params={**params, "offset": 1}).json()
    assert page["items"][0]["id"] == first["id"]
    page = client.get(ROOT + "/trades", headers=headers, params={**params, "date_to": "2026-01-11T00:00:00Z"}).json()
    assert page["total"] == 1 and page["items"][0]["id"] == first["id"]
    assert client.get(ROOT + "/trades", headers=headers, params={**params, "position_id": first["position_id"], "kind": "etf"}).json()["total"] == 0
    for kind in ["etf", "fund", "bond", "other"]:
        assert client.get(ROOT + "/trades", headers=headers, params={"kind": kind}).json()["total"] == 1
    assert client.get(ROOT + "/trades", headers=headers, params={"kind": " "}).status_code == 422
    assert client.get(ROOT, headers=headers).json()["trade_count"] == 8


def test_concurrent_sales_cannot_sell_the_same_shares_twice(investment):
    client, sessions, headers, _, _ = investment
    if sessions.kw["bind"].dialect.name != "postgresql":
        pytest.skip("Concurrent connections require isolated PostgreSQL")
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = [pool.submit(trade, client, headers, first["position_id"], request_id=key, quantity="100") for key in ["one", "two"]]
        assert sorted(job.result().status_code for job in jobs) == [200, 409]
    assert client.get(ROOT, headers=headers).json()["positions"][0]["quantity"] == 0


def test_editing_historical_buy_recalculates_realized_and_remaining_cost(investment):
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    pid = first["position_id"]
    assert trade(client, headers, pid).status_code == 200
    body = {"request_id": "edit-cost", "revision": 1, "position_id": pid, "action": "buy",
            "happened_at": first["happened_at"], "quantity": "100", "unit_price": "20", "fee": "5"}
    response = client.put(ROOT + f"/trades/{first['id']}", headers=headers, json=body)
    assert response.status_code == 200
    assert client.put(ROOT + f"/trades/{first['id']}", headers=headers, json=body).json() == response.json()
    assert client.put(ROOT + f"/trades/{first['id']}", headers=headers,
                      json={**body, "unit_price": "30"}).status_code == 409
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["holding_cost"] == 1002.5 and row["realized_gain"] == 492.5 and row["total_gain"] == 90


def test_invalid_trade_inputs_and_oversized_market_values_do_not_commit(investment):
    client, sessions, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"], quantity="200")
    pid = first["position_id"]
    for fields in [
        {"quantity": "-1"}, {"quantity": "0"}, {"unit_price": "-1"}, {"fee": "-1"}, {"happened_at": "2099-01-01T00:00:00Z"},
        {"happened_at": "2026-01-01T00:00:00"}, {"action": "dividend", "quantity": "1"},
        {"action": "fee", "quantity": "0", "unit_price": "0", "cash_amount": "10", "fee": "5"},
    ]:
        assert trade(client, headers, pid, **fields).status_code == 422
    response = client.put(ROOT + f"/positions/{pid}", headers=headers,
                           json={"request_id": "bad-price", "revision": 1, **instrument(linked["id"], current_price="9999999999999999")})
    assert response.status_code == 422
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(InvestmentTrade)) == 1
        assert db.get(InvestmentPosition, pid).revision == 1


def test_multiple_account_currencies_are_kept_separate(investment):
    client, sessions, headers, uid, _ = investment
    linked = link(client, headers)
    buy(client, headers, linked["id"])
    with sessions() as db:
        db.add(UserAccountProjection(user_id=uid, sync_id="usd", name="美元证券", currency="USD", account_type="investment", initial_balance=5000))
        db.commit()
    usd = link(client, headers, account_id="usd", key="usd-link")
    buy(client, headers, usd["id"], request_id="usd-buy", new_position=instrument(usd["id"], current_price="15"))
    data = client.get(ROOT, headers=headers).json()
    assert {row["currency"]: row["market_value"] for row in data["accounts"]} == {"CNY": 1200, "USD": 1500}
    assert all(row["cash"] is None for row in data["accounts"])


def test_date_search_filters_before_count_and_includes_end_date_correctly(investment):
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    pid = first["position_id"]
    assert trade(client, headers, pid, request_id="last-second", quantity="1",
                 happened_at="2026-01-10T23:59:59+08:00").status_code == 200
    assert trade(client, headers, pid, request_id="next-day", quantity="1",
                 happened_at="2026-01-11T00:00:00+08:00").status_code == 200
    params = {"date_from": "2026-01-10T00:00:00+08:00", "date_to": "2026-01-11T00:00:00+08:00",
              "account_link_id": linked["id"], "label": "养老", "limit": 1}
    page = client.get(ROOT + "/trades", headers=headers, params=params).json()
    assert page["total"] == 2 and len(page["items"]) == 1
    assert page["items"][0]["action"] == "sell"
    second = client.get(ROOT + "/trades", headers=headers, params={**params, "offset": 1}).json()
    assert second["items"][0]["id"] == first["id"]
    next_day = client.get(ROOT + "/trades", headers=headers, params={
        "date_from": "2026-01-11T00:00:00+08:00", "date_to": "2026-01-12T00:00:00+08:00",
    }).json()
    assert next_day["total"] == 1


@pytest.mark.parametrize("params", [
    {"date_from": "2026-01-11T00:00:00Z", "date_to": "2026-01-10T00:00:00Z"},
    {"date_from": "2026-01-10T00:00:00Z", "date_to": "2026-01-10T00:00:00Z"},
    {"date_from": "2026-01-10T00:00:00"},
])
def test_invalid_date_queries_are_rejected(investment, params):
    client, _, headers, _, _ = investment
    assert client.get(ROOT + "/trades", headers=headers, params=params).status_code == 422
