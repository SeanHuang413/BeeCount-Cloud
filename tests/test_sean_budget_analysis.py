from test_sean_finance import finance  # noqa: F401

from src.models import Ledger, LedgerMember, ReadBudgetProjection, ReadTxProjection

PATH = "/api/v1/sean-finance/budget-analysis"


def test_private_budget_offsets(finance):  # noqa: F811
    client, sessions, headers, uid, lid = finance
    with sessions() as db:
        db.add(ReadBudgetProjection(user_id=uid, ledger_id=lid, sync_id="b", category_sync_id="food",
                                    budget_type="category", amount=200, period="monthly"))
        db.commit()

    def post(**kwargs):
        return client.post(PATH, headers=headers, json={"ledger_id": "finance", **kwargs})

    rule = dict(kind="rule", source="refund", mode="ratio", parts=[dict(category="food", value=10000)])
    assert post(**rule).status_code == 422
    assert post(kind='history', source='2026-01').status_code == 422
    edit = dict(kind="allocation", month="2026-01", amount=8000, source="income")
    assert post(**edit, parts=[dict(category="food", value=8001)]).status_code == 409
    assert post(**edit, parts=[dict(category="other", value=100)]).status_code == 422
    result = post(**edit, parts=[dict(category="food", value=7000)])
    assert result.status_code == 200
    assert result.json() == {"ok": True}
    url = PATH + "?ledger_id=finance&start=2026-01&end=2026-01"
    feb = PATH + "?ledger_id=finance&start=2026-02&end=2026-02"
    assert client.get(feb, headers=headers).json() == []
    assert len(client.get(feb + "&received_from=2026-02-01T00:00:00Z&received_to=2026-03-01T00:00:00Z",
                          headers=headers).json()) == 1
    assert client.get(PATH + "?ledger_id=finance&start=2026-01&end=2027-01", headers=headers).status_code == 422
    assert post(**edit, parts=[dict(category="food", value=7000)]).status_code == 409
    assert client.get(url.replace("finance&", "other&"), headers=headers).status_code == 404
    with sessions() as db:
        tx = db.get(ReadTxProjection, (lid, "income"))
        assert tx.amount == 80
        tx.amount = 75
        db.commit()
    rows = client.get(url, headers=headers).json()
    invalid = next(row for row in rows if row["kind"] == "allocation")
    assert not invalid["valid"]
    assert post(**edit, revision=invalid["revision"], remove=True).status_code == 200
    assert client.get(url, headers=headers).json() == []
    with sessions() as db:
        member = db.query(LedgerMember).filter_by(ledger_id=lid, user_id=uid).one()
        member.role = "viewer"
        db.commit()
    assert post(**edit, parts=[dict(category="food", value=100)]).status_code in (403, 404)

def test_budget_start_months(finance):  # noqa: F811
    client, sessions, headers, uid, lid = finance
    with sessions() as db:
        for key in ("food", "rent", None):
            db.add(ReadBudgetProjection(user_id=uid, ledger_id=lid, sync_id=key or "t", category_sync_id=key,
                                        budget_type="category" if key else "total", amount=200, period="monthly"))
        db.commit()
    path = PATH + "/start-months"
    url = path + "?ledger_id=finance"
    assert client.get(url, headers=headers).json() == {"revision": "", "months": {}}

    def save(months, revision=""):
        return client.post(path, headers=headers, json=dict(ledger_id="finance", offset=0,
                                                           months=months, revision=revision))

    assert save({"category:unknown": "2020-01"}).status_code == 422
    assert save({"total": "2020-13"}).status_code == 422
    months = {"total": "2020-01", "category:food": "2020-05", "category:rent": "2021-07"}
    assert save({**months, "end:total": "2020-08"}).status_code == 422
    assert save({**months, "end:category:food": "2020-04"}).status_code == 422
    assert save({"end:category:unknown": "2021-01"}).status_code == 422
    months.update({"end:total": "2099-01", "end:category:food": "2020-05"})
    saved = save(months).json()
    assert saved["months"] == months
    assert client.get(url, headers=headers).json() == saved
    assert client.get(path + "?ledger_id=other", headers=headers).status_code == 404
    with sessions() as db:
        second = Ledger(user_id=uid, external_id="second", currency="CNY")
        db.add(second)
        db.flush()
        db.add(LedgerMember(ledger_id=second.id, user_id=uid, role="owner"))
        db.add(ReadBudgetProjection(user_id=uid, ledger_id=second.id, sync_id="food", category_sync_id="food",
                                    budget_type="category", amount=200, period="monthly"))
        db.commit()
    second_url = path + "?ledger_id=second"
    assert client.get(second_url, headers=headers).json()["months"] == {}
    other = {"category:food": "2022-03"}
    assert client.post(path, headers=headers, json=dict(ledger_id="second", offset=0,
                                                       months=other, revision="")).status_code == 200
    assert client.get(url, headers=headers).json() == saved
    assert save({}).status_code == 409
    reset = save({}, saved["revision"]).json()
    assert client.get(url, headers=headers).json()["months"] == {}
    assert client.get(second_url, headers=headers).json()["months"] == other
    with sessions() as db:
        db.query(LedgerMember).filter_by(ledger_id=lid, user_id=uid).one().role = "viewer"
        db.commit()
    assert save(months, reset["revision"]).status_code in (403, 404)
