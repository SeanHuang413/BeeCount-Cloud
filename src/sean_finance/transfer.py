"""Portable, additive migration of the two cloud-only finance registers."""
import json
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, ConfigDict, Field, ValidationError, create_model
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_scopes
from ..models import Ledger, User
from ..sean_investment.calculations import calculate
from ..sean_investment.models import (
    InvestmentAccount,
    InvestmentCapture,
    InvestmentOperation,
    InvestmentPosition,
    InvestmentTrade,
)
from ..sean_investment.schemas import PositionFields, TradeDetails
from ..security import SCOPE_WEB_READ, SCOPE_WEB_WRITE
from ..time_utils import as_utc
from .assets import account_rows
from .locking import lock_user
from .models import TermDeposit, TermDepositEvent, TermDepositLabel, TermDepositLabelAssignment
from .term_schemas import TermDetails

router = APIRouter(prefix="/record-transfer", tags=["Sean record transfer"])
TABLES = {
    "term": [TermDepositLabel, TermDeposit, TermDepositLabelAssignment, TermDepositEvent],
    "investment": [InvestmentAccount, InvestmentPosition, InvestmentTrade, InvestmentOperation, InvestmentCapture],
}


class Archive(BaseModel):
    model_config = ConfigDict(extra="forbid")
    format: Literal["beecount-sean-records"]
    version: Literal[1]
    domain: Literal["term", "investment"]
    exported_at: datetime
    accounts: list[dict[str, str]] = Field(max_length=10000)
    ledgers: dict[str, str]
    records: dict[str, list[dict[str, Any]]]


def row_data(row):
    return {c.name: getattr(row, c.name) for c in row.__table__.columns if c.name != "user_id"}


def wire(value):
    return jsonable_encoder(value, custom_encoder={Decimal: str})


def owned_rows(db, user, model):
    query = select(model)
    if model is TermDepositLabelAssignment:
        query = query.join(TermDeposit, TermDeposit.id == model.deposit_id).where(TermDeposit.user_id == user.id)
    else:
        query = query.where(model.user_id == user.id)
    return list(db.scalars(query))


@router.get("/{domain}", dependencies=[Depends(require_scopes(SCOPE_WEB_READ))])
def export_records(domain: Literal["term", "investment"], response: Response,
                   user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    records = {model.__tablename__: [wire(row_data(row)) for row in owned_rows(db, user, model)]
               for model in TABLES[domain]}
    response.headers["Cache-Control"] = "no-store"
    return {"format": "beecount-sean-records", "version": 1, "domain": domain,
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "accounts": [{"id": a["id"], "name": a["name"], "currency": a.get("currency") or "CNY"}
                         for a in account_rows(db, user)],
            "ledgers": {row.id: row.external_id for row in db.scalars(select(Ledger).where(Ledger.user_id == user.id))},
            "records": records}


def validated(model, rows):
    fields: dict[str, Any] = {}
    for column in model.__table__.columns:
        if column.name == "user_id":
            continue
        typ = column.type.python_type
        options: dict[str, Any] = {}
        if typ is str:
            options["max_length"] = column.type.length
        if typ is Decimal:
            options.update(max_digits=column.type.precision, decimal_places=column.type.scale, allow_inf_nan=False)
        if column.name == "revision":
            options["ge"] = 1
        fields[column.name] = (typ | None if column.nullable else typ, Field(..., **options))
    schema = create_model(model.__name__ + "Archive", __config__=ConfigDict(extra="forbid"), **fields)
    try:
        result = [schema.model_validate(row).model_dump() for row in rows]
        for row in result:
            if model is TermDeposit:
                TermDetails.model_validate({**row, "request_id": "migration"})
                if row["status"] not in {"active", "renewed", "withdrawn", "early_withdrawn", "cancelled"}:
                    raise ValueError("Invalid deposit status")
                if row["maturity_date"] <= row["start_date"] or row["parent_id"] == row["id"]:
                    raise ValueError("Invalid deposit dates or parent")
            elif model is InvestmentPosition:
                PositionFields.model_validate(row)
            elif model is InvestmentTrade:
                TradeDetails.model_validate({**row, "request_id": "migration"})
            elif model is InvestmentAccount and row["cash_basis"] is not None and row["cash_basis"] < 0:
                raise ValueError("Invalid cash basis")
            elif model is TermDepositEvent and not isinstance(row["payload"].get("after"), dict):
                raise ValueError("Invalid event payload")
        return result
    except (ValidationError, ValueError) as exc:
        raise HTTPException(422, f"{model.__tablename__}: 记录字段或金额格式无效") from exc


def same(left, right):
    if isinstance(left, datetime) and isinstance(right, datetime):
        return as_utc(left) == as_utc(right)
    return left == right


def restore(archive, db, user):
    models = TABLES[archive.domain]
    if set(archive.records) != {m.__tablename__ for m in models}:
        raise HTTPException(422, "迁移文件缺少记录表，或包含不支持的记录表")
    if sum(map(len, archive.records.values())) > 100000:
        raise HTTPException(422, "迁移文件最多支持 100,000 条记录")
    data = {m: validated(m, archive.records[m.__tablename__]) for m in models}
    keys = {m: {r["deposit_id" if m is TermDepositLabelAssignment else "id"] for r in rows}
            for m, rows in data.items()}
    if archive.domain == "term":
        parents = {r["id"]: r["parent_id"] for r in data[TermDeposit]}
        checked = set()
        for key in parents:
            path = set()
            node = key
            while node is not None and node not in checked:
                if node in path:
                    raise HTTPException(422, "存单续存关系存在循环")
                path.add(node)
                node = parents.get(node)
            checked.update(path)
    current_accounts = account_rows(db, user)
    mapping = {}
    for old in archive.accounts:
        if not {"id", "name", "currency"} <= old.keys() or old["id"] in mapping:
            raise HTTPException(422, "账户清单无效或重复")
        candidates = [a for a in current_accounts if a["id"] == old["id"]]
        if not candidates:
            candidates = [a for a in current_accounts if a["name"] == old["name"]
                          and (a.get("currency") or "CNY").upper() == old["currency"].upper()]
        if len(candidates) == 1 and (candidates[0].get("currency") or "CNY").upper() == old["currency"].upper():
            mapping[old["id"]] = candidates[0]["id"]
    ledger_map = {old: next((r.id for r in db.scalars(select(Ledger).where(
        Ledger.user_id == user.id, Ledger.external_id == external))), old)
        for old, external in archive.ledgers.items()}
    # Only known reference fields are translated; notes and arbitrary strings stay intact.
    def translate(value):
        if isinstance(value, list):
            return [translate(v) for v in value]
        if not isinstance(value, dict):
            return value
        return {k: mapping.get(v, v) if k == "account_id" and isinstance(v, str)
                else ledger_map.get(v, v) if k == "ledger_id" and isinstance(v, str)
                else translate(v) for k, v in value.items()}

    counts = {}
    deferred_parents = []
    for model, rows in data.items():
        inserted = skipped = 0
        seen = set()
        for original in rows:
            values = translate(original)
            pk = "deposit_id" if model is TermDepositLabelAssignment else "id"
            key = values[pk]
            if key in seen:
                raise HTTPException(422, "迁移文件包含重复 ID")
            seen.add(key)
            if model in (TermDeposit, InvestmentAccount):
                if original["account_id"] not in mapping:
                    raise HTTPException(409, f"请先同步原账户，或创建同名同币种账户：{original['account_name']}")
            # Never attach imported children to another user's existing records.
            for column in model.__table__.columns:
                for fk in column.foreign_keys:
                    if column.name == "user_id" or not values.get(column.name):
                        continue
                    target = next((m for m in models if m.__tablename__ == fk.column.table.name), None)
                    if target is None:
                        continue
                    ref = values[column.name]
                    if ref not in keys[target]:
                        raise HTTPException(422, f"{model.__tablename__}: 关联记录不在迁移文件内")
            existing = db.get(model, key)
            if existing is not None:
                owner = (db.get(TermDeposit, key).user_id if model is TermDepositLabelAssignment else existing.user_id)
                if owner != user.id or not all(same(getattr(existing, k), v) for k, v in values.items()):
                    raise HTTPException(409, "记录 ID 已存在且内容不同，已取消全部导入，请核对记录")
                skipped += 1
                continue
            if model is not TermDepositLabelAssignment:
                values["user_id"] = user.id
            if model is TermDeposit and values["parent_id"]:
                deferred_parents.append((key, values["parent_id"]))
                values["parent_id"] = None
            db.add(model(**values))
            inserted += 1
        db.flush()
        counts[model.__tablename__] = {"inserted": inserted, "skipped": skipped}
    for key, parent in deferred_parents:
        db.get(TermDeposit, key).parent_id = parent
    db.flush()
    if archive.domain == "investment":
        trades: dict[str, list] = {}
        for trade in owned_rows(db, user, InvestmentTrade):
            trades.setdefault(trade.position_id, []).append(trade)
        for position in owned_rows(db, user, InvestmentPosition):
            calculate(trades.get(position.id, []), position.current_price)
    return {"tables": counts, "inserted": sum(c["inserted"] for c in counts.values()),
            "skipped": sum(c["skipped"] for c in counts.values())}


@router.post("/{domain}", dependencies=[Depends(require_scopes(SCOPE_WEB_WRITE))])
def import_records(domain: Literal["term", "investment"], archive: Archive,
                   apply: bool = Query(default=False), user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    if archive.domain != domain or len(json.dumps(archive.model_dump(mode="json"))) > 20 * 1024 * 1024:
        raise HTTPException(422, "文件类型不符或超过 20 MB")
    try:
        lock_user(db, user)
        result = restore(archive, db, user)
        if apply:
            db.commit()
        else:
            db.rollback()
        return {**result, "applied": apply}
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "记录名称、账户或请求编号冲突，全部导入已取消") from exc
    except Exception:
        db.rollback()
        raise
