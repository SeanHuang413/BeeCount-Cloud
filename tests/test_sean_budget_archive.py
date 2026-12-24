from datetime import datetime, timezone

from test_sean_finance import finance  # noqa: F401

from src.models import SyncChange


def test_archived_history_is_opt_in_and_read_only(finance):  # noqa: F811
    client, sessions, headers, uid, lid = finance
    with sessions() as db:
        for month, payload in enumerate([{"type": "category", "categoryId": "food", "amount": 100},
                                         {"amount": 150}, {}], 1):
            db.add(SyncChange(user_id=uid, ledger_id=lid, entity_type="budget", entity_sync_id="old",
                              action="upsert" if payload else "delete", payload_json=payload,
                              updated_at=datetime(2026, month, 1, tzinfo=timezone.utc)))
        db.commit()
    path = "/api/v1/sean-finance/budget-analysis/history?ledger_id=finance"
    assert "old" not in client.get(path, headers=headers).json()
    rows = client.get(path + "&include_archived=true", headers=headers).json()["old"]
    assert [(v["category_id"], v["amount"], v["deleted"]) for v in rows] == [
        ("food", 100, False), ("food", 150, False), ("food", 150, True)]
    assert "old" not in client.get(path, headers=headers).json()
