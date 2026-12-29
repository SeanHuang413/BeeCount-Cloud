"""Daily observations only; past missing observations are never fabricated."""
import asyncio
import logging
from contextlib import suppress
from datetime import datetime, timezone

from sqlalchemy import select

from ..database import SessionLocal, get_db
from ..models import User
from ..sean_investment.history import capture as capture_investment
from .assets import capture, observation_zone
from .balance_sheets import archive, boundary, close_due
from .benefits import router as benefits_router
from .router import lock_user, router

logger = logging.getLogger(__name__)
_checked = None


def capture_due(at: datetime | None = None):
    global _checked
    zone = observation_zone()
    now = at or datetime.now(timezone.utc)
    local = now.astimezone(zone)
    check = local >= boundary(local).replace(minute=5) and _checked != (SessionLocal, boundary(local))
    complete = True
    # Save a real observation when first enabled in a month, and near each day's end.
    with SessionLocal() as db:
        ids = list(db.scalars(select(User.id)))
    for user_id in ids:
        if check or (local.hour == 23 and local.minute >= 58):
            with SessionLocal() as db:
                try:
                    user = db.get(User, user_id)
                    if user is not None:
                        lock_user(db, user)
                        close_due(db, user, local)
                        if check:
                            archive(db, user, local)
                        db.commit()
                except Exception:
                    complete = False
                    db.rollback()
                    logger.exception("Balance sheet failed for user %s", user_id)
        # Independent transactions: one domain's failure must not erase the other's observation.
        for name, observe in (("asset", capture), ("investment", capture_investment)):
            with SessionLocal() as db:
                try:
                    user = db.get(User, user_id)
                    if user is None:
                        continue
                    lock_user(db, user)
                    observe(db, user, "enabled:" + local.strftime("%Y-%m"), now)
                    if local.hour == 23 and local.minute >= 55:
                        observe(db, user, "daily:" + local.strftime("%Y-%m-%d"), now)
                    db.commit()
                except Exception:
                    db.rollback()
                    logger.exception("Sean %s observation failed for user %s", name, user_id)
    if check and complete:
        _checked = (SessionLocal, boundary(local))


def install(app, api_prefix: str):
    app.include_router(router, prefix=api_prefix)
    app.include_router(benefits_router, prefix=api_prefix)

    async def run():
        while True:
            try:
                await asyncio.to_thread(capture_due)
            except Exception:
                # A temporary connection failure while loading users must not kill the task.
                logger.exception("Sean observation cycle failed; retrying next minute")
            # Avoid drifting past the last minute when the batch takes time.
            local = datetime.now(timezone.utc).astimezone(observation_zone())
            delay = 60
            if (local.hour == 23 and local.minute >= 58) or (
                local.day == 1 and local.hour == 0 and local.minute == 4
            ):
                delay = max(1, 60 - local.second)
            await asyncio.sleep(delay)

    async def start():
        if get_db in app.dependency_overrides:
            return
        app.state.sean_finance_task = asyncio.create_task(run())

    async def stop():
        task = getattr(app.state, "sean_finance_task", None)
        if task:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task

    app.on_event("startup")(start)
    app.on_event("shutdown")(stop)
