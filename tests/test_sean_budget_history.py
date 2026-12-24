from datetime import datetime, timezone

from test_sean_finance import finance  # noqa: F401

from src.models import ReadBudgetProjection, SyncChange


def test_budget_versions(finance):  # noqa: F811
    client, sessions, headers, uid, lid = finance
    with sessions() as db:
        db.add(ReadBudgetProjection(user_id=uid, ledger_id=lid, sync_id="b", amount=1500))
        for month, payload in enumerate([{"amount": 500}, {}, {"amount": 1000},
                                         {"enabled": False}, {"enabled": True, "amount": 1500}], 1):
            db.add(SyncChange(user_id=uid, ledger_id=lid, entity_type="budget", entity_sync_id="b",
                              action="upsert" if payload else "delete", payload_json=payload,
                              updated_at=datetime(2026, month, 1, tzinfo=timezone.utc)))
        db.commit()
    path = "/api/v1/sean-finance/budget-analysis/history?ledger_id="
    rows = client.get(path + "finance", headers=headers).json()["b"]
    assert [(r["amount"], r["enabled"]) for r in rows] == [(1000, True), (1000, False), (1500, True)]
    assert client.get(path + "other", headers=headers).status_code == 404
