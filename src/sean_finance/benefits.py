"""Private valuation history. Only the resulting account balance enters sync."""
import hashlib
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..concurrency import lock_sync_writer
from ..database import get_db
from ..deps import get_current_user, require_scopes
from ..models import Ledger, SyncChange, User, UserAccountProjection
from ..routers.read._shared import _is_ledger_deleted
from ..routers.write._shared import (
    _OWNER_ONLY_ROLES,
    _commit_write,
    _payload_with_actor,
    _prepare_write,
)
from ..schemas import WriteCommitMeta
from ..security import SCOPE_WEB_READ, SCOPE_WEB_WRITE
from ..snapshot_builder import latest_change_id
from ..snapshot_mutator import update_account
from .assets import account_rows, observation_zone
from .benefit_activity import official_activity
from .models import BenefitEntry

router = APIRouter(prefix="/sean-finance/benefits", tags=["Sean benefits"])
LIMIT = 99_999_999_999_999


class Change(BaseModel):
    request_id: UUID
    account_id: str = Field(min_length=1, max_length=255)
    revision: str = Field(min_length=64, max_length=64)
    action: Literal["create", "edit", "delete", "reconcile"]
    entry_id: str | None = None
    day: date | None = None
    label: str = Field(default="", max_length=100)
    note: str = Field(default="", max_length=300)
    cents: int = Field(default=0, strict=True, ge=-LIMIT, le=LIMIT)


def _legacy_write_state(db: Session, user: User, only: str) -> list[dict]:
    # Do not attach history to projection rows: projections can be rebuilt.
    # A delete followed by reuse of the same sync ID starts a new history.
    deleted = {key: change for key, change in db.execute(select(SyncChange.entity_sync_id, func.max(SyncChange.change_id)).where(
        SyncChange.user_id == user.id, SyncChange.entity_type == "account", SyncChange.action == "delete"
    ).group_by(SyncChange.entity_sync_id))}
    accounts = {a.sync_id: a for a in db.scalars(select(UserAccountProjection).where(
        UserAccountProjection.user_id == user.id,
        UserAccountProjection.account_type.in_(("social_fund", "insurance")),
    ))}
    query = select(BenefitEntry).where(BenefitEntry.user_id == user.id)
    if only:
        query = query.where(BenefitEntry.account_id == only)
    groups: dict[str, list[BenefitEntry]] = {}
    for item in db.scalars(query.order_by(BenefitEntry.day.desc(), BenefitEntry.created_at.desc(), BenefitEntry.id)):
        if item.generation == deleted.get(item.account_id, 0):
            groups.setdefault(item.account_id, []).append(item)
    rows = account_rows(db, user)
    results = []
    for row in rows:
        key = row["id"]
        if key not in accounts or (only and only != key):
            continue
        account = accounts[key]
        currency = (account.currency or "CNY").upper()
        raw = Decimal(str(account.initial_balance or 0)) * 100
        actual = int(Decimal(str(row["balance"])) * 100)
        initial = int(raw)
        items = groups.get(key, [])
        opening = next((i.cents for i in items if i.kind == "opening"), initial)
        entries = [dict(id=i.id, kind=i.kind, day=i.day.isoformat(), cents=i.cents,
                        label=i.label, note=i.note) for i in items if i.kind != "opening"]
        expected = opening + sum(i.cents for i in items if i.kind != "opening")
        blocked = ""
        if any(i.currency != currency for i in items):
            blocked = "账户币种已变更，请先核对原币种。"
        elif row["tx_count"]:
            blocked = "余额取自官方账户。请在官方 App 登记流水。"
        elif Decimal(str(row["balance"])) * 100 != raw or raw != initial:
            blocked = "存在普通交易或余额精度异常，请先在官方账户中核对。"
        elif abs(actual) > LIMIT:
            blocked = "余额超出支持范围。"
        generation = deleted.get(key, 0)
        version = (key, generation, account.source_change_id, currency, actual, opening, entries)
        recent_labels = list(dict.fromkeys(
            item.label.strip()
            for item in sorted(items, key=lambda item: item.created_at, reverse=True)
            if item.kind == "manual" and item.label.strip()
        ))[:6]
        results.append(dict(
            recent_labels=recent_labels,
            id=key, name=row["name"], currency=currency, account_type=account.account_type,
            balance=actual, expected=expected, opening=opening, entries=entries, blocked=blocked,
            generation=generation, initialized=bool(items),
            revision=hashlib.sha256(repr(version).encode()).hexdigest(),
        ))
    return results


@router.get("", dependencies=[Depends(require_scopes(SCOPE_WEB_READ))])
def list_benefits(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = [row for row in account_rows(db, user) if row["account_type"] in {"social_fund", "insurance"}]
    currencies = {row["id"]: (row.get("currency") or "CNY").upper() for row in rows}
    activity = official_activity(db, user, currencies)
    return [
        {
            "id": row["id"], "name": row["name"], "account_type": row["account_type"],
            "currency": currencies[row["id"]],
            "balance": int(Decimal(str(row["balance"])) * 100),
            "official_opening": int(Decimal(str(row["initial_balance"] or 0)) * 100),
            "official_entries": activity.get(row["id"], []),
        }
        for row in rows
    ]


def apply_entry(db: Session, user: User, body: Change) -> int:
    rows = _legacy_write_state(db, user, body.account_id)
    if not rows:
        raise HTTPException(404, "找不到本人名下的保障账户")
    row = rows[0]
    if row["revision"] != body.revision or row["blocked"]:
        raise HTTPException(409, row["blocked"] or "账户或流水已变化，请刷新后重新核对")
    now = datetime.now(timezone.utc)
    today = now.astimezone(observation_zone()).date()
    delta = row["balance"] - row["expected"]

    def add(kind: str, day: date, amount: int, label: str, note: str = ""):
        db.add(BenefitEntry(id=str(uuid4()), user_id=user.id, account_id=body.account_id,
                            generation=row["generation"], currency=row["currency"], kind=kind,
                            day=day, cents=amount, label=label, note=note, created_at=now))

    if body.action == "reconcile":
        if not delta:
            raise HTTPException(409, "余额一致，无需核对")
        add("external", today, delta, "外部余额变动")
        return row["balance"]
    if delta:
        raise HTTPException(409, "官方余额与流水不一致，请先核对")
    previous = 0
    if body.action in ("edit", "delete"):
        if not any(i["id"] == body.entry_id and i["kind"] == "manual" for i in row["entries"]):
            raise HTTPException(404, "未找到可编辑的流水")
        entry = db.get(BenefitEntry, body.entry_id)
        if entry is None:
            raise HTTPException(409, "流水已变更")
        previous = entry.cents
        db.delete(entry)
    amount = 0
    if body.action != "delete":
        if not body.day or body.day > today or not body.label.strip() or not body.cents:
            raise HTTPException(422, "请填写有效日期、项目及非零金额")
        amount = body.cents
        if not row["initialized"]:
            add("opening", today, row["balance"], "期初余额")
        add("manual", body.day, amount, body.label.strip(), body.note.strip())
    target = row["balance"] + amount - previous
    if not 0 <= target <= LIMIT:
        raise HTTPException(422, "变动后余额不能为负数或超出支持范围")
    return target


@router.post("", dependencies=[Depends(require_scopes(SCOPE_WEB_WRITE))])
async def change_benefit(body: Change, request: Request, user: User = Depends(get_current_user),
                         db: Session = Depends(get_db)) -> WriteCommitMeta:
    payload = body.model_dump(mode="json")
    key = "benefit:" + str(body.request_id)
    device = "web-sean-benefits"

    def prepare():
        lock_sync_writer(db)
        # The standard writer requires a live owner ledger as a notification context.
        ledgers = db.scalars(select(Ledger).where(Ledger.user_id == user.id).order_by(Ledger.created_at))
        owner = next((item for item in ledgers if not _is_ledger_deleted(db, ledger_id=item.id)), None)
        if not owner:
            raise HTTPException(409, "请先创建本人拥有的账本")
        ledger, replay = _prepare_write(
            db=db, current_user=user, ledger_external_id=owner.external_id, required_roles=_OWNER_ONLY_ROLES,
            idempotency_key=key, device_id=device, method=request.method, path=request.url.path, payload=payload,
        )
        if ledger.user_id != user.id:
            raise HTTPException(403, "只能更新自己的账户")
        return ledger, replay, latest_change_id(db, ledger.id)

    try:
        ledger, replay, base = await run_in_threadpool(prepare)
        if replay:
            return replay

        def mutate(snapshot: dict):
            target = apply_entry(db, user, body)
            if body.action == "reconcile":
                return snapshot, body.account_id
            patch = _payload_with_actor({"initial_balance": target / 100}, user, ledger=ledger)
            # Normalizing the entire snapshot can change defaults on unrelated accounts.
            for index, account in enumerate(snapshot["accounts"]):
                if account["syncId"] == body.account_id:
                    updated = update_account({"accounts": [account]}, body.account_id, patch)
                    snapshot["accounts"][index] = updated["accounts"][0]
                    return snapshot, body.account_id
            raise HTTPException(409, "账户已变更，请刷新")

        return await _commit_write(
            request=request, db=db, current_user=user, ledger=ledger, base_change_id=base,
            request_payload=payload, idempotency_key=key, device_id=device,
            audit_action="sean_benefit_" + body.action, mutate=mutate,
        )
    except Exception:
        db.rollback()
        raise
