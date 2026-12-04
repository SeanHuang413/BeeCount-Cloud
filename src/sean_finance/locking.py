from sqlalchemy import select
from sqlalchemy.orm import Session

from ..concurrency import lock_sqlite_writer
from ..models import User


def lock_user(db: Session, user: User) -> None:
    lock_sqlite_writer(db)
    db.execute(select(User.id).where(User.id == user.id).with_for_update()).scalar_one()
