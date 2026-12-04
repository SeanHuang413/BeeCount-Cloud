from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..concurrency import lock_sync_writer
from ..database import get_db
from ..deps import get_current_user, require_scopes
from ..models import User
from ..security import SCOPE_WEB_WRITE
from .locking import lock_user
from .models import TermDeposit, TermDepositLabel, TermDepositLabelAssignment

router = APIRouter(prefix="/labels")


class LabelCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class LabelUpdate(LabelCreate):
    revision: int = Field(ge=1)


def label_record(row: TermDepositLabel) -> dict:
    return {"id": row.id, "name": row.name, "revision": row.revision}


def list_labels(db: Session, user: User) -> list[dict]:
    return [label_record(row) for row in db.scalars(select(TermDepositLabel).where(
        TermDepositLabel.user_id == user.id,
    ).order_by(TermDepositLabel.name_key, TermDepositLabel.id))]


def label_name(raw: str) -> str:
    name = raw.strip()
    if not name or name == "未分类":
        raise HTTPException(422, "请输入标签名称，未分类为系统保留名称")
    return name


def assign_label(db: Session, user: User, row: TermDeposit, label_id: str | None):
    if label_id is None:
        row.label_assignment = None
        return
    label = db.get(TermDepositLabel, label_id)
    if label is None or label.user_id != user.id:
        raise HTTPException(404, "标签不存在，请选择你自己的定期标签")
    if row.label_assignment is None:
        row.label_assignment = TermDepositLabelAssignment(label=label)
    else:
        row.label_assignment.label = label


@router.post("", dependencies=[Depends(require_scopes(SCOPE_WEB_WRITE))])
def create_label(body: LabelCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    lock_sync_writer(db)
    lock_user(db, user)
    name = label_name(body.name)
    existing = db.scalar(select(TermDepositLabel).where(
        TermDepositLabel.user_id == user.id, TermDepositLabel.name_key == name.casefold(),
    ))
    if existing:
        return label_record(existing)
    row = TermDepositLabel(id=str(uuid4()), user_id=user.id, name=name, name_key=name.casefold(),
                           revision=1, created_at=datetime.now(timezone.utc))
    db.add(row)
    db.commit()
    return label_record(row)


@router.put("/{label_id}", dependencies=[Depends(require_scopes(SCOPE_WEB_WRITE))])
def rename_label(label_id: str, body: LabelUpdate, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)) -> dict:
    lock_sync_writer(db)
    lock_user(db, user)
    row = db.get(TermDepositLabel, label_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(404, "标签不存在")
    name = label_name(body.name)
    if row.name == name:
        return label_record(row)
    if row.revision != body.revision:
        raise HTTPException(409, "标签已修改，请刷新后重试")
    duplicate = db.scalar(select(TermDepositLabel.id).where(
        TermDepositLabel.user_id == user.id, TermDepositLabel.name_key == name.casefold(),
        TermDepositLabel.id != row.id,
    ))
    if duplicate:
        raise HTTPException(409, "已有同名标签，请选择其他名称")
    row.name, row.name_key, row.revision = name, name.casefold(), row.revision + 1
    db.commit()
    return label_record(row)
