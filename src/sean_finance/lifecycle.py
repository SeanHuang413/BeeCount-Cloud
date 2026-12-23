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
from .benefits import router as benefits_router
from .router import lock_user, router

logger = logging.getLogger(__name__)


def capture_due(at: datetime | None = None):
    zone = observation_zone()
    now = at or datetime.now(timezone.utc)
    local = now.astimezone(zone)
    # Save a real observation when first enabled in a month, and near each day's end.
    with SessionLocal() as db:
        ids = list(db.scalars(select(User.id)))
    for user_id in ids:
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
            await asyncio.sleep(60)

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
