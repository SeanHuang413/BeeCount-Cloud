from decimal import Decimal

from sqlalchemy import func, select
from test_category_delete_validation import _login_web, _register
from test_sean_finance import finance  # noqa: F401
from test_sean_investments import ROOT, buy, instrument, investment, link, trade  # noqa: F401

from src.models import SyncChange, UserAccountProjection
from src.sean_investment.calculations import goal_progress
from src.sean_investment.models import InvestmentOperation


def goal_body(**extra):
    return {"request_id": "goals", "revision": 1, "target_amount": "2000", "target_quantity": "200", **extra}


def test_targets_reduce_on_partial_sales_and_reset_on_full_sale_without_modifying_accounts(investment):  # noqa: F811
    client, sessions, headers, uid, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    pid = first["position_id"]
    url = ROOT + f"/positions/{pid}/goals"
    response = client.put(url, headers=headers, json=goal_body())
    assert response.status_code == 200, response.text
    assert client.put(url, headers=headers, json=goal_body()).json() == response.json()
    assert trade(client, headers, pid, quantity="50").status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["goal_progress"]["amount"] == {"target": 2000, "completed": 502.5, "remaining": 1497.5, "percent": 25.13, "met": False}
    assert row["goal_progress"]["quantity"] == {"target": 200, "completed": 50, "remaining": 150, "percent": 25, "met": False}
    assert trade(client, headers, pid, request_id="sell-rest", quantity="50").status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["quantity"] == 0 and row["buy_quantity"] == 100
    assert row["goal_progress"]["amount"] == {"target": 2000, "completed": 0, "remaining": 2000, "percent": 0, "met": False}
    assert row["goal_progress"]["quantity"] == {"target": 200, "completed": 0, "remaining": 200, "percent": 0, "met": False}
    with sessions() as db:
        assert db.get(UserAccountProjection, (uid, "bank")).initial_balance == 19950
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 0
        assert db.scalar(select(func.count()).select_from(InvestmentOperation)) == 5


def test_single_targets_can_be_removed_or_partially_changed(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    url = ROOT + f"/positions/{first['position_id']}/goals"
    assert client.put(url, headers=headers, json=goal_body()).status_code == 200
    response = client.put(url, headers=headers, json={"request_id": "clear-amount", "revision": 2, "target_amount": None})
    assert response.status_code == 200 and response.json()["target_amount"] is None and response.json()["target_quantity"] == 200
    response = client.put(url, headers=headers, json={"request_id": "clear-all", "revision": 3, "target_quantity": None})
    assert response.status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["goal_progress"] == {"amount": None, "quantity": None}
    response = client.put(url, headers=headers, json=goal_body(request_id="stale"))
    assert response.status_code == 409


def test_goals_recalculate_after_corrections_and_deleted_buys(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    pid = first["position_id"]
    client.put(ROOT + f"/positions/{pid}/goals", headers=headers, json=goal_body())
    edited = client.put(ROOT + f"/trades/{first['id']}", headers=headers, json={"request_id": "correct-buy", "revision": 1,
        "position_id": pid, "action": "buy", "happened_at": first["happened_at"], "quantity": "200", "unit_price": "10", "fee": "5"})
    assert edited.status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["goal_progress"]["amount"]["percent"] == 100.25 and row["goal_progress"]["amount"]["remaining"] == 0
    assert row["goal_progress"]["quantity"]["percent"] == 100 and row["goal_progress"]["quantity"]["met"]
    removed = client.request("DELETE", ROOT + f"/trades/{first['id']}", headers=headers,
                             json={"request_id": "remove-buy", "revision": 2})
    assert removed.status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["buy_quantity"] == 0 and row["goal_progress"]["amount"]["completed"] == 0
    assert row["goal_progress"]["quantity"]["remaining"] == 200


def test_inline_position_targets_and_legacy_price_update_preserve_goals(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"], new_position=instrument(linked["id"], target_amount="2000", target_quantity="1000"))
    pid = first["position_id"]
    response = client.put(ROOT + f"/positions/{pid}", headers=headers,
                           json={"request_id": "price-only", "revision": 1, **instrument(linked["id"], current_price="15")})
    assert response.status_code == 200 and response.json()["target_amount"] == 2000 and response.json()["target_quantity"] == 1000
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["goal_progress"]["amount"]["completed"] == 1005 and row["goal_progress"]["quantity"]["completed"] == 100


def test_fractional_shares_buy_fees_and_other_cash_events_use_correct_goal_basis(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"], quantity="0.1", unit_price="10", fee="0.01",
                new_position=instrument(linked["id"], target_amount="3.02", target_quantity="0.3"))
    pid = first["position_id"]
    assert trade(client, headers, pid, request_id="buy2", action="buy", quantity="0.2", unit_price="10", fee="0.01").status_code == 200
    assert trade(client, headers, pid, request_id="cash-div", action="dividend", quantity="0", unit_price="0", cash_amount="100", fee="0").status_code == 200
    assert trade(client, headers, pid, request_id="extra-fee", action="fee", quantity="0", unit_price="0", cash_amount="10", fee="0").status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["buy_quantity"] == 0.3
    assert row["goal_progress"]["amount"] == {"target": 3.02, "completed": 3.02, "remaining": 0, "percent": 100, "met": True}
    assert row["goal_progress"]["quantity"]["met"]


def test_targets_are_validated_private_and_conflict_safe(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    url = ROOT + f"/positions/{first['position_id']}/goals"
    for fields in [{"target_amount": "0"}, {"target_quantity": "-1"}, {"target_amount": "1.001"}, {"target_quantity": "0.000000001"}]:
        assert client.put(url, headers=headers, json=goal_body(**fields)).status_code == 422
    _register(client, "goal-other@example.com")
    other = {"Authorization": "Bearer " + _login_web(client, "goal-other@example.com")["access_token"]}
    assert client.put(url, headers=other, json=goal_body()).status_code == 404
    assert client.put(url, headers=headers, json=goal_body()).status_code == 200
    assert client.put(url, headers=headers, json=goal_body(target_amount="3000")).status_code == 409


def test_rounding_cannot_mark_an_unfinished_goal_complete():
    result = goal_progress(Decimal("99.99999999"), Decimal("100"))
    assert result is not None
    assert result["percent"] == 99.99 and not result["met"] and result["remaining"] > 0
    exceeded = goal_progress(Decimal("110"), Decimal("100"))
    assert exceeded is not None and exceeded["percent"] == 110


def test_sale_edits_deletions_and_rebuy_recalculate_holding_goals(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"], quantity="200", fee="0",
                new_position=instrument(linked["id"], target_amount="2000", target_quantity="200"))
    pid = first["position_id"]
    sold = trade(client, headers, pid, quantity="50", unit_price="1000", fee="100").json()
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["goal_progress"]["amount"]["completed"] == 1500 and row["goal_progress"]["amount"]["percent"] == 75
    assert row["goal_progress"]["quantity"]["completed"] == 150 and not row["goal_progress"]["quantity"]["met"]
    edited = client.put(ROOT + f"/trades/{sold['id']}", headers=headers, json={
        "request_id": "edit-sale", "revision": 1, "position_id": pid, "action": "sell",
        "happened_at": sold["happened_at"], "quantity": "100", "unit_price": "1000", "fee": "100",
    })
    assert edited.status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["goal_progress"]["amount"]["percent"] == 50 and row["goal_progress"]["quantity"]["percent"] == 50
    assert client.request("DELETE", ROOT + f"/trades/{sold['id']}", headers=headers,
                          json={"request_id": "delete-sale", "revision": 2}).status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["goal_progress"]["amount"]["met"] and row["goal_progress"]["quantity"]["met"]
    assert trade(client, headers, pid, request_id="close-position", quantity="200", fee="0").status_code == 200
    assert trade(client, headers, pid, request_id="rebuy", action="buy", quantity="20", unit_price="5", fee="0",
                 happened_at="2026-01-21T10:00:00Z").status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["goal_progress"]["amount"]["completed"] == 100 and row["goal_progress"]["quantity"]["completed"] == 20


def test_fractional_sale_and_dividend_corrections_do_not_inflate_goals(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"], quantity="0.3", unit_price="10", fee="0.02",
                new_position=instrument(linked["id"], target_amount="3.02", target_quantity="0.3"))
    pid = first["position_id"]
    dividend = trade(client, headers, pid, request_id="dividend", action="dividend", quantity="0", unit_price="0", cash_amount="100", fee="2").json()
    assert trade(client, headers, pid, request_id="fractional-sale", quantity="0.1", fee="0").status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["dividends"] == 98
    assert row["goal_progress"]["amount"]["completed"] == 2.01 and row["goal_progress"]["amount"]["percent"] == 66.56
    assert row["goal_progress"]["quantity"]["completed"] == 0.2 and row["goal_progress"]["quantity"]["percent"] == 66.67
    assert client.put(ROOT + f"/trades/{dividend['id']}", headers=headers, json={
        "request_id": "edit-dividend", "revision": 1, "position_id": pid, "action": "dividend",
        "happened_at": dividend["happened_at"], "cash_amount": "50", "fee": "1",
    }).status_code == 200
    updated = client.get(ROOT, headers=headers).json()["positions"][0]
    assert updated["dividends"] == 49 and updated["goal_progress"] == row["goal_progress"]
