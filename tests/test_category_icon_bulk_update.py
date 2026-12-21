"""Bulk icon UI uses ordinary partial category writes, preserving category structure."""
from __future__ import annotations

from base64 import b64decode

from sqlalchemy import select
from test_category_parent_links import categories, create, full_snapshot, write
from test_category_parent_links import workspace as workspace  # noqa: F401

from src.models import SyncChange
from src.routers import attachments


def test_icon_only_patch_preserves_classification_and_emits_user_sync(workspace, tmp_path, monkeypatch):
    client, token, _, _, sessions = workspace
    monkeypatch.setattr(attachments, "_attachment_root", lambda: tmp_path)
    parent = create(workspace, "精品购物", sort_order=8)
    child = create(workspace, "美团", level=2, sort_order=17,
                   parent_name="精品购物", parent_sync_id=parent, icon="shopping_bag", icon_type="material")
    original = {row["id"]: row for row in categories(workspace)}
    png = b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=")
    response = client.post("/api/v1/attachments/category-icons/upload",
                           headers={"Authorization": f"Bearer {token}"},
                           files={"file": ("merchant-meituan.png", png, "image/png")})
    assert response.status_code == 200, response.text
    uploaded = response.json()
    changed = write(workspace, "PATCH", f"/{child}", icon="category", icon_type="custom", custom_icon_path="",
                    icon_cloud_file_id=uploaded["file_id"], icon_cloud_sha256=uploaded["sha256"])
    assert changed.status_code == 200, changed.text
    current = {row["id"]: row for row in categories(workspace)}
    for category_id in [parent, child]:
        for field in ["id", "name", "kind", "level", "sort_order", "parent_name", "parent_sync_id"]:
            assert current[category_id][field] == original[category_id][field]
    assert current[child]["icon_cloud_file_id"] == uploaded["file_id"]
    with sessions() as db:
        change = db.scalar(select(SyncChange).where(SyncChange.entity_sync_id == child)
                           .order_by(SyncChange.change_id.desc()))
        assert change is not None and change.scope == "user" and change.entity_type == "category"
    assert uploaded["file_id"] in str(full_snapshot(workspace))
