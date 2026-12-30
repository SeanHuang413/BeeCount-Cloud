from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select
from test_sean_finance import ROOT, finance  # noqa: F401

from src.models import ReadTxProjection, UserAccountProjection
from src.sean_finance import balance_sheets as sheets
from src.sean_finance import lifecycle
from src.sean_finance.models import AssetCapture, TermDeposit

URL = ROOT + "/balance-sheets"


def test_official_balances_split_positive_debt_and_count_principal_once():
    rows = [
        {"id": kind, "name": kind, "account_type": kind, "currency": "CNY",
         "opening": str(amount), "principal": principal}
        for kind, amount, principal in [
            ("bank_card", 1000, 300), ("credit_card", -500, 0), ("loan", 200, 0),
            ("deposit", 400, 0), ("investment", 600, 0), ("receivable", 100, 0),
        ]
    ]
    data = sheets.statement({"currency": "CNY", "rates": {"CNY": 1}, "accounts": rows}, {})
    assert data["values"] == {
        "assets": 2300, "debt": 500, "net": 1800, "ratio": 21.74,
        "liquid": 700, "term": 700, "investment": 600, "other": 300,
    }


def test_closing_and_freeze(finance, monkeypatch):  # noqa: F811
    client, sessions, headers, uid, lid = finance
    zone = ZoneInfo("Asia/Shanghai")
    monkeypatch.setattr(lifecycle, "SessionLocal", sessions)
    monkeypatch.setattr(lifecycle, "observation_zone", lambda: zone)
    monkeypatch.setattr(sheets, "observation_zone", lambda: zone)
    at = datetime(2025, 12, 31, 15, 59, tzinfo=timezone.utc)
    with sessions() as db:
        for a in db.scalars(select(UserAccountProjection).where(UserAccountProjection.user_id == uid)):
            a.account_type = "bank_card" if a.sync_id == "cash" else "cash"
        db.add(TermDeposit(id="term", user_id=uid, account_id="cash", account_name="bank", bank_name="x",
                           currency="CNY", title="deposit", principal=300, annual_rate=2, term_months=12,
                           start_date=date(2025, 3, 1), maturity_date=date(2026, 3, 1),
                           created_at=at, updated_at=at))
        db.commit()
    lifecycle.capture_due(at)
    lifecycle.capture_due(at)
    with sessions() as db:
        for sid, when, amount in [("last", at.replace(second=50), 50), ("next", at.replace(hour=16, minute=0), 90)]:
            db.add(ReadTxProjection(ledger_id=lid, user_id=uid, sync_id=sid, tx_type="income",
                                    amount=amount, happened_at=when, account_sync_id="cash", currency_code="CNY"))
        db.commit()
    lifecycle.capture_due(at.replace(hour=16, minute=4))
    assert client.get(URL, headers=headers).json()["rows"] == []
    lifecycle.capture_due(at.replace(hour=16, minute=5))
    first = client.get(URL, headers=headers).json()["rows"]
    assert len(first) == 1
    assert first[0]["month"] == "2025-12"
    assert first[0]["values"] == dict(assets=1050, debt=0, net=1050, liquid=750, investment=0,
                                      term=300, other=0, ratio=0)
    with sessions() as db:
        db.delete(db.get(TermDeposit, "term"))
        db.commit()
    assert client.post(URL + "/check", headers=headers).json()["created"] == 0
    assert client.get(URL, headers=headers).json()["rows"] == first
    assert client.get(URL + "/preview", headers=headers).json()["values"]["term"] == 0
    assert client.get(URL).status_code in (401, 403)
    assert all("accounts" in row for row in client.get(ROOT + "/assets/captures", headers=headers).json())


def test_old_capture_and_missing_month(finance):  # noqa: F811
    client, sessions, headers, uid, _ = finance
    with sessions() as db:
        for day in (28, 29):
            db.add(AssetCapture(id=str(day), capture_key=f"daily:2024-02-{day}", user_id=uid,
                                month="2024-02", captured_at=datetime(2024, 2, day, 23, 55, tzinfo=timezone.utc),
                                timezone="UTC", payload={"accounts": [
                                    dict(id="a", name="x", currency="CNY", balance=day)],
                                    "currency": "CNY", "rates": {"CNY": 1}}))
        db.commit()
    assert client.post(URL + "/check", headers=headers).json() == {"created": 1}
    row, = client.get(URL, headers=headers).json()["rows"]
    assert row["values"]["net"] == 29
    assert row["values"]["term"] is None and row["warnings"]


def test_conversion_and_incomplete_data():
    rates = {"CNY": 1}
    data = {"accounts": [
        dict(id="invest", name="ETF", currency="USD", opening="100", account_type="investment"),
        dict(id="card", name="card", currency="CNY", opening="-200", account_type="credit_card"),
    ], "currency": "CNY", "rates": rates}
    assert sheets.statement(data, {})["values"] is None
    rates["USD"] = 7
    assert sheets.statement(data, {})["values"] == dict(
        assets=700, investment=700, debt=200, net=500, term=0, liquid=0, other=0, ratio=28.57)


def test_restart_after_missing_month_uses_frozen_observation(finance, monkeypatch):  # noqa: F811
    client, sessions, headers, uid, _ = finance
    monkeypatch.setattr(lifecycle, "SessionLocal", sessions)
    monkeypatch.setattr(lifecycle, "observation_zone", lambda: timezone.utc)
    monkeypatch.setattr(lifecycle, "_checked", None)
    stamp = datetime(2026, 2, 28, 23, 58, tzinfo=timezone.utc)
    lifecycle.capture_due(stamp)
    with sessions() as db:
        account = db.scalar(select(UserAccountProjection).where(
            UserAccountProjection.user_id == uid, UserAccountProjection.sync_id == "cash"))
        account.name = "renamed"
        account.initial_balance = 1200
        db.commit()
    lifecycle.capture_due(stamp.replace(minute=59))
    with sessions() as db:
        account = db.scalar(select(UserAccountProjection).where(
            UserAccountProjection.user_id == uid, UserAccountProjection.sync_id == "cash"))
        db.delete(account)
        db.commit()
    lifecycle.capture_due(datetime(2026, 4, 2, tzinfo=timezone.utc))
    row, = client.get(URL, headers=headers).json()["rows"]
    assert row["month"] == "2026-02"
    assert row["warnings"]
    assert row["values"]["assets"] == 1110
    assert any(a["name"] == "renamed" for a in row["accounts"])
    assert client.post(URL + "/check", headers=headers).json()["created"] == 0
