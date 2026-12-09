from test_sean_finance import finance  # noqa: F401
from test_sean_investments import ROOT, buy, instrument, investment, link, trade  # noqa: F401


def test_free_shares_do_not_spend_cash_and_zero_cost_can_be_sold(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    assert client.put(ROOT + f"/accounts/{linked['id']}/cash-basis", headers=headers, json={
        "request_id": "cash", "revision": 1, "amount": "100", "as_of": "2026-01-16T00:00:00Z",
    }).status_code == 200
    baseline_cash = client.get(ROOT, headers=headers).json()["accounts"][0]["cash"]
    fields = {"unit_price": "0", "fee": "0", "happened_at": "2026-01-17T10:00:00Z",
              "new_position": instrument(linked["id"], target_amount="1000", target_quantity="200")}
    first = buy(client, headers, linked["id"], **fields)
    assert buy(client, headers, linked["id"], **fields) == first
    data = client.get(ROOT, headers=headers).json()
    row = data["positions"][0]
    assert row["quantity"] == 100 and row["holding_cost"] == 0 and row["average_cost"] == 0
    assert row["market_value"] == 1200 and row["unrealized_gain"] == 1200 and row["unrealized_percent"] is None
    assert row["buy_outflow"] == 0 and row["goal_progress"]["amount"]["completed"] == 0
    assert row["goal_progress"]["quantity"]["completed"] == 100 and row["dividends"] == 0
    assert data["accounts"][0]["cash"] == baseline_cash and data["accounts"][0]["recorded_total"] == 20000
    assert trade(client, headers, first["position_id"], quantity="100", unit_price="10", fee="1").status_code == 200
    data = client.get(ROOT, headers=headers).json()
    row = data["positions"][0]
    assert row["quantity"] == 0 and row["holding_cost"] == 0 and row["average_cost"] is None
    assert row["realized_gain"] == 999 and row["total_gain"] == 999
    assert row["goal_progress"]["quantity"]["completed"] == 0 and row["goal_progress"]["amount"]["completed"] == 0
    assert data["accounts"][0]["cash"] == baseline_cash + 999 and data["accounts"][0]["recorded_total"] == 20000


def test_extra_shares_preserve_total_cost_and_cannot_be_removed_after_sale(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    pid = first["position_id"]
    extra = trade(client, headers, pid, request_id="extra", action="buy", quantity="100", unit_price="0", fee="0",
                  happened_at="2026-01-15T10:00:00Z")
    assert extra.status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["quantity"] == 200 and row["holding_cost"] == 1005 and row["average_cost"] == 5.025
    assert row["buy_outflow"] == 1005 and row["buy_quantity"] == 200
    assert trade(client, headers, pid, quantity="150", unit_price="10", fee="0").status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["quantity"] == 50 and row["holding_cost"] == 251.25 and row["realized_gain"] == 746.25
    assert client.request("DELETE", ROOT + f"/trades/{extra.json()['id']}", headers=headers,
                          json={"request_id": "remove-extra", "revision": 1}).status_code == 409


def test_zero_price_with_fees_and_edit_recalculate_cost(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"], unit_price="0", fee="2", quantity="10")
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["holding_cost"] == 2 and row["average_cost"] == 0.2 and row["buy_outflow"] == 2
    response = client.put(ROOT + f"/trades/{first['id']}", headers=headers, json={
        "request_id": "remove-fee", "revision": 1, "position_id": first["position_id"], "action": "buy",
        "happened_at": first["happened_at"], "quantity": "10", "unit_price": "0", "fee": "0",
    })
    assert response.status_code == 200
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["holding_cost"] == 0 and row["buy_outflow"] == 0 and row["unrealized_percent"] is None


def test_free_buy_requires_an_explicit_price_and_positive_quantity(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    body = {"request_id": "incomplete", "new_position": instrument(linked["id"]), "action": "buy",
            "happened_at": "2026-01-10T10:00:00Z", "quantity": "10", "fee": "0"}
    assert client.post(ROOT + "/trades", headers=headers, json=body).status_code == 422
    for fields in [{"unit_price": "-1"}, {"unit_price": "0", "quantity": "0"}]:
        assert client.post(ROOT + "/trades", headers=headers, json={**body, **fields}).status_code == 422
    assert client.get(ROOT, headers=headers).json()["positions"] == []
