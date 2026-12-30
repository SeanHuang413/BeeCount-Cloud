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


def test_history_workflow(finance):  # noqa: F811
    client, sessions, headers, uid, lid = finance

    def post(**body):
        return client.post(URL + "/history", headers=headers, json=body)

    plan = post(mode="fill").json()
    assert plan["first"] == "2026-01-10"
    assert plan["rows"][0]["after"]["values"]["net"] == 900
    assert plan["rows"][1]["after"]["values"]["net"] == 910
    assert not client.get(URL, headers=headers).json()["rows"]
    assert post(mode="fill", confirm=plan["version"]).status_code == 200
    assert not post(mode="fill").json()["rows"]
    assert not client.get(ROOT + "/assets/captures", headers=headers).json()
    op = dict(mode="range", start="2026-01", end="2026-01")
    version = post(**op).json()["version"]
    with sessions() as db:
        db.scalar(select(ReadTxProjection).where(ReadTxProjection.ledger_id == lid,
                                                  ReadTxProjection.sync_id == "expense")).amount = 200
        db.commit()
    assert post(**op, confirm=version).status_code == 409
    assert client.get(URL, headers=headers).json()["stale"][:2] == ["2026-01", "2026-02"]
    plan = post(**op).json()
    assert plan["rows"][0]["after"]["values"]["net"] == 800
    assert post(**op, confirm=plan["version"]).status_code == 200
    assert client.get(URL, headers=headers).json()["stale"][0] == "2026-02"
    assert post(mode="range", start="9999-01").status_code == 422


def test_restore_original(finance):  # noqa: F811
    client, sessions, headers, uid, _ = finance
    with sessions() as db:
        db.add(AssetCapture(id="original", user_id=uid, capture_key="statement:2026-01",
                            month="2026-01", timezone="UTC", captured_at=datetime(2026, 2, 1),
                            payload={"month": "2026-01", "currency": "CNY", "values": None, "warnings": []}))
        db.commit()
    for mode in ("adjust", "restore"):
        body = dict(mode=mode, start="2026-01")
        plan = client.post(URL + "/history", headers=headers, json=body).json()
        body["confirm"] = plan["version"]
        assert client.post(URL + "/history", headers=headers, json=body).status_code == 200
        row = client.get(URL, headers=headers).json()["rows"][0]
        assert bool(row.get("correction")) == (mode == "adjust")
        with sessions() as db:
            assert db.get(AssetCapture, "original").payload["values"] is None


def test_history_account_brand_snapshot(finance):  # noqa: F811
    client, sessions, headers, uid, _ = finance
    with sessions() as db:
        account = db.get(UserAccountProjection, (uid, "cash"))
        account.bank_name = "招商银行"
        account.card_last_four = "1234"
        db.commit()
    plan = client.post(URL + "/history", headers=headers, json={"mode": "fill"}).json()
    assert client.post(URL + "/history", headers=headers,
                       json={"mode": "fill", "confirm": plan["version"]}).status_code == 200
    with sessions() as db:
        db.get(UserAccountProjection, (uid, "cash")).bank_name = "工商银行"
        db.commit()
    saved = client.get(URL, headers=headers).json()["rows"][-1]["accounts"][0]
    assert saved["bank_name"] == "招商银行" and saved["card_last_four"] == "1234"
    current = client.get(URL + "/preview", headers=headers).json()["accounts"]
    assert next(a for a in current if a["id"] == "cash")["bank_name"] == "工商银行"


def test_preview_matches_live_account_balance(finance):  # noqa: F811
    client, sessions, headers, uid, lid = finance
    with sessions() as db:
        db.add(ReadTxProjection(ledger_id=lid, user_id=uid, sync_id="future", tx_type="income",
                                amount=25, happened_at=datetime(2090, 1, 1, tzinfo=timezone.utc),
                                account_sync_id="cash", currency_code="CNY"))
        db.commit()
        from src.models import User
        expected = {a["id"]: a["balance"] for a in sheets.account_rows(db, db.get(User, uid))}
    live = client.get(URL + "/preview", headers=headers).json()
    assert {a["id"]: a["balance"] for a in live["accounts"]} == expected


def test_linked_investment_only_reclassifies_estimates(finance):  # noqa: F811
    from src.sean_investment.models import InvestmentAccount

    client, sessions, headers, uid, _ = finance
    body = {"mode": "fill"}
    body["confirm"] = client.post(URL + "/history", headers=headers, json=body).json()["version"]
    assert client.post(URL + "/history", headers=headers, json=body).status_code == 200
    with sessions() as db:
        db.add(InvestmentAccount(id="link", user_id=uid, account_id="cash", account_name="现金",
                                 currency="CNY", created_at=datetime.now(timezone.utc)))
        db.commit()
    jan = client.get(URL, headers=headers).json()["rows"][-1]
    assert jan["values"]["investment"] == jan["values"]["net"] == 900
    assert jan["values"]["other"] == 0
    live = client.get(URL + "/preview", headers=headers).json()
    assert live["values"]["investment"] == 860
    with sessions() as db:
        saved = db.scalar(select(AssetCapture).where(AssetCapture.month == "2026-01"))
        assert saved.payload["values"]["investment"] == 0
    rows = [dict(id="cash", currency="USD"), dict(id="cash", currency="CNY", account_type="bank_card")]
    assert sheets.classify_accounts(rows, {("cash", "CNY")}) == rows
