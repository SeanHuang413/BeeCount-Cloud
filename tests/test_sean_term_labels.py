from concurrent.futures import ThreadPoolExecutor

import pytest
from sqlalchemy import delete, func, select, text
from test_category_delete_validation import _login_web, _register
from test_sean_finance import finance  # noqa: F401
from test_sean_term_deposits import ROOT, create, draft, renewal, term  # noqa: F401

from src.models import SyncChange
from src.sean_finance.models import (
    TermDeposit,
    TermDepositEvent,
    TermDepositLabel,
    TermDepositLabelAssignment,
)


def label(client, headers, name="备用金定期"):
    response = client.post(ROOT + "/labels", headers=headers, json={"name": name})
    assert response.status_code == 200, response.text
    return response.json()


def test_labels_are_private_normalized_and_idempotent(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    first = label(client, headers, "  Travel 定期  ")
    assert first["name"] == "Travel 定期"
    assert label(client, headers, "travel 定期")["id"] == first["id"]
    for name in [" ", "未分类", "x" * 81]:
        assert client.post(ROOT + "/labels", headers=headers, json={"name": name}).status_code == 422
    _register(client, "label-other@example.com")
    other = {"Authorization": "Bearer " + _login_web(client, "label-other@example.com")["access_token"]}
    assert client.get(ROOT, headers=other).json()["labels"] == []
    assert client.put(ROOT + f"/labels/{first['id']}", headers=other,
                      json={"name": "偷改", "revision": 1}).status_code == 404
    assert client.post(ROOT, headers=other, json=draft(label_id=first["id"])).status_code == 404
    other_label = label(client, other, "其他人的定期")
    assert client.post(ROOT, headers=headers, json=draft(label_id=other_label["id"])).status_code == 404
    assert client.get(ROOT, headers=headers).json()["labels"] == [first]
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(TermDepositLabel)) == 2
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 0


def test_renaming_labels_updates_current_items_without_rewriting_history(term):  # noqa: F811
    client, _, headers, _, _ = term
    tag = label(client, headers)
    first = create(client, headers, principal="5000", label_id=tag["id"])
    create(client, headers, key="second", principal="6000", label_id=tag["id"])
    renamed = client.put(ROOT + f"/labels/{tag['id']}", headers=headers, json={"name": "教育定期", "revision": 1})
    assert renamed.status_code == 200 and renamed.json()["revision"] == 2
    items = client.get(ROOT, headers=headers).json()["items"]
    assert all(row["label_name"] == "教育定期" and row["label_id"] == tag["id"] for row in items)
    event = client.get(ROOT + f"/{first['id']}/events", headers=headers).json()[0]
    assert event["payload"]["after"]["label_name"] == "备用金定期"
    assert client.put(ROOT + f"/labels/{tag['id']}", headers=headers,
                      json={"name": "养老定期", "revision": 1}).status_code == 409
    second = label(client, headers, "养老定期")
    assert client.put(ROOT + f"/labels/{tag['id']}", headers=headers,
                      json={"name": second["name"], "revision": 2}).status_code == 409


def test_editing_changes_or_clears_a_single_label_and_omission_preserves_it(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    a, b = label(client, headers), label(client, headers, "养老定期")
    row = create(client, headers, label_id=a["id"])
    url = ROOT + f"/{row['id']}"
    updated = client.put(url, headers=headers, json={**draft("edit"), "revision": 1})
    assert updated.status_code == 200 and updated.json()["label_id"] == a["id"]
    updated = client.put(url, headers=headers, json={**draft("change", label_id=b["id"]), "revision": 2})
    assert updated.status_code == 200 and updated.json()["label_id"] == b["id"]
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(TermDepositLabelAssignment)) == 1
    updated = client.put(url, headers=headers, json={**draft("clear", label_id=None), "revision": 3})
    assert updated.status_code == 200 and updated.json()["label_id"] is None
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(TermDepositLabelAssignment)) == 0
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 0


@pytest.mark.parametrize("choice", ["inherit", "replace", "clear"])
def test_renewal_inherits_label_unless_explicitly_changed(term, choice):  # noqa: F811
    client, sessions, headers, _, _ = term
    a, b = label(client, headers), label(client, headers, "教育定期")
    row = create(client, headers, label_id=a["id"])
    body = renewal()
    if choice != "inherit":
        body["label_id"] = b["id"] if choice == "replace" else None
    response = client.post(ROOT + f"/{row['id']}/renew", headers=headers, json=body)
    assert response.status_code == 200, response.text
    expected = a["id"] if choice == "inherit" else b["id"] if choice == "replace" else None
    assert response.json()["label_id"] == expected
    assert client.post(ROOT + f"/{row['id']}/renew", headers=headers, json=body).json() == response.json()
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(TermDeposit)) == 2
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 1


def test_invalid_label_does_not_post_interest_or_change_deposit(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    row = create(client, headers)
    response = client.post(ROOT + f"/{row['id']}/renew", headers=headers, json=renewal(label_id="missing"))
    assert response.status_code == 404
    with sessions() as db:
        assert db.get(TermDeposit, row["id"]).status == "active"
        assert db.scalar(select(func.count()).select_from(TermDepositEvent)) == 1
        assert db.scalar(select(func.count()).select_from(SyncChange)) == 0


def test_assignment_is_cleaned_up_when_its_deposit_is_deleted(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    tag = label(client, headers)
    row = create(client, headers, label_id=tag["id"])
    with sessions() as db:
        if db.get_bind().dialect.name == "sqlite":
            db.execute(text("PRAGMA foreign_keys=ON"))
        db.execute(delete(TermDeposit).where(TermDeposit.id == row["id"]))
        db.commit()
        assert db.scalar(select(func.count()).select_from(TermDepositLabelAssignment)) == 0
        assert db.get(TermDepositLabel, tag["id"]) is not None


def test_concurrent_duplicate_label_creation_keeps_one_label(term):  # noqa: F811
    client, sessions, headers, _, _ = term
    if sessions.kw["bind"].dialect.name != "postgresql":
        pytest.skip("Concurrent connections require the isolated PostgreSQL fixture")
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: label(client, headers), range(2)))
    assert responses[0]["id"] == responses[1]["id"]
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(TermDepositLabel)) == 1
