"""The user-global category list should not resolve unused per-ledger metadata."""
from __future__ import annotations

from unittest.mock import Mock

from test_category_parent_links import create
from test_category_parent_links import workspace as workspace  # noqa: F401

from src.routers.read import workspace as workspace_router


def test_workspace_categories_avoid_unused_ledger_metadata(workspace, monkeypatch):
    client, token, _, _, _ = workspace
    category_id = create(workspace, "分类读取性能", icon="category", sort_order=7)
    resolve_name = Mock(wraps=workspace_router._resolve_ledger_name)
    latest_change = Mock(wraps=workspace_router._get_latest_change_id)
    monkeypatch.setattr(workspace_router, "_resolve_ledger_name", resolve_name)
    monkeypatch.setattr(workspace_router, "_get_latest_change_id", latest_change)
    response = client.get("/api/v1/read/workspace/categories",
                          headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200, response.text
    category = next(row for row in response.json() if row["id"] == category_id)
    assert category["name"] == "分类读取性能"
    assert category["sort_order"] == 7
    assert category["ledger_id"] == category["ledger_name"] == ""
    assert category["tx_count"] == 0
    assert category["amount_total"] == 0
    assert category["last_change_id"] > 0
    assert resolve_name.call_count == 0
    assert latest_change.call_count == 0
