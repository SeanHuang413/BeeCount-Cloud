import pytest
from sqlalchemy import func, select
from test_category_delete_validation import _login_web, _register
from test_sean_finance import finance  # noqa: F401
from test_sean_investments import ROOT, buy, instrument, investment, link, trade  # noqa: F401

from src.models import SyncChange
from src.sean_investment.models import InvestmentPosition, InvestmentTrade


def test_custom_kind_saved_reused_filtered_and_scoped(investment):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"], new_position=instrument(linked["id"], kind="  Gold  "))
    buy(client, headers, linked["id"], request_id="second", new_position=instrument(linked["id"], kind="gold", code="SECOND"))
    buy(client, headers, linked["id"], request_id="third", new_position=instrument(linked["id"], kind="stock"))
    assert trade(client, headers, first["position_id"]).status_code == 200
    data = client.get(ROOT, headers=headers).json()
    assert [row["kind"] for row in data["positions"]].count("Gold") == 2
    assert client.post(ROOT + "/positions", headers=headers, json={"request_id": "case-duplicate", **instrument(linked["id"], kind="gold")}).status_code == 409
    params = {"kind": " gold ", "account_link_id": linked["id"], "label": "养老", "limit": 1}
    page = client.get(ROOT + "/trades", headers=headers, params=params).json()
    assert page["total"] == 3 and page["items"][0]["action"] == "sell"
    assert len(client.get(ROOT + "/trades", headers=headers, params={**params, "offset": 1}).json()["items"]) == 1
    assert client.get(ROOT + "/trades", headers=headers, params={**params, "position_id": first["position_id"]}).json()["total"] == 2
    assert client.get(ROOT + "/trades", headers=headers, params={**params, "date_to": "2026-01-11T00:00:00Z"}).json()["total"] == 2
    _register(client, "kind-other@example.com")
    other_headers = {"Authorization": "Bearer " + _login_web(client, "kind-other@example.com")["access_token"]}
    assert client.get(ROOT, headers=other_headers).json()["positions"] == []
    assert client.get(ROOT + "/trades", headers=other_headers, params={"kind": "Gold"}).json()["total"] == 0


def test_kind_change_preserves_trades_and_prevents_case_duplicate(investment):  # noqa: F811
    client, sessions, headers, _, _ = investment
    linked = link(client, headers)
    first = buy(client, headers, linked["id"])
    body = {"request_id": "custom-kind", "revision": 1, **instrument(linked["id"], kind="黄金")}
    response = client.put(ROOT + f"/positions/{first['position_id']}", headers=headers, json=body)
    assert response.status_code == 200 and response.json()["kind"] == "黄金"
    assert client.put(ROOT + f"/positions/{first['position_id']}", headers=headers, json=body).json() == response.json()
    assert client.post(ROOT + "/positions", headers=headers, json={"request_id": "duplicate", **instrument(linked["id"], kind="黄金")}).status_code == 409
    row = client.get(ROOT, headers=headers).json()["positions"][0]
    assert row["quantity"] == 100 and row["holding_cost"] == 1005
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(InvestmentTrade)) == 1
        assert db.scalar(select(func.count()).select_from(InvestmentPosition)) == 1
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 0


@pytest.mark.parametrize("kind", ["", "   ", "自" * 17, "黄金\n理财", "gold\x00", 123])
def test_invalid_kind_cannot_create_position(investment, kind):  # noqa: F811
    client, sessions, headers, _, _ = investment
    linked = link(client, headers)
    assert client.post(ROOT + "/positions", headers=headers, json={"request_id": "invalid", **instrument(linked["id"], kind=kind)}).status_code == 422
    if isinstance(kind, str):
        assert client.get(ROOT + "/trades", headers=headers, params={"kind": kind}).status_code == 422
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(InvestmentPosition)) == 0


@pytest.mark.parametrize(("supplied", "expected"), [("股票", "stock"), ("STOCK", "stock"), ("ETF", "etf"), ("基金", "fund"), ("债券", "bond"), ("其他", "other"), ("自" * 16, "自" * 16), ("all", "all")])
def test_builtin_compatibility_and_custom_length_boundary(investment, supplied, expected):  # noqa: F811
    client, _, headers, _, _ = investment
    linked = link(client, headers)
    buy(client, headers, linked["id"], new_position=instrument(linked["id"], kind=supplied))
    assert client.get(ROOT, headers=headers).json()["positions"][0]["kind"] == expected
    assert client.get(ROOT + "/trades", headers=headers, params={"kind": supplied}).json()["total"] == 1
