import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from sqlalchemy import select
from test_sean_finance import finance  # noqa: F401
from test_sean_investments import buy, investment, link  # noqa: F401

from src.sean_finance import lifecycle
from src.sean_finance.models import AssetCapture
from src.sean_investment.models import InvestmentCapture


def test_failed_investment_observation_keeps_assets_and_retries_without_duplicates(investment, monkeypatch):  # noqa: F811
    client, sessions, headers, _, _ = investment
    linked = link(client, headers)
    buy(client, headers, linked["id"])
    monkeypatch.setattr(lifecycle, "SessionLocal", sessions)
    monkeypatch.setattr(lifecycle, "observation_zone", lambda: ZoneInfo("Asia/Shanghai"))
    at = datetime(2026, 12, 31, 15, 56, tzinfo=timezone.utc)
    observe = lifecycle.capture_investment

    def fail_after_insert(*args):
        observe(*args)
        raise RuntimeError("simulated failure before commit")

    monkeypatch.setattr(lifecycle, "capture_investment", fail_after_insert)
    lifecycle.capture_due(at)
    with sessions() as db:
        assert len(db.scalars(select(AssetCapture)).all()) == 2
        assert db.scalars(select(InvestmentCapture)).all() == []
    monkeypatch.setattr(lifecycle, "capture_investment", observe)
    lifecycle.capture_due(at)
    lifecycle.capture_due(at)
    with sessions() as db:
        assert len(db.scalars(select(AssetCapture)).all()) == 2
        assert {r.request_key for r in db.scalars(select(InvestmentCapture))} == {
            "enabled:2026-12", "daily:2026-12-31",
        }
    # Restart after a missed day: collect the actual new month, never invent the missed daily capture.
    lifecycle.capture_due(datetime(2027, 1, 2, 4, tzinfo=timezone.utc))
    with sessions() as db:
        rows = db.scalars(select(InvestmentCapture)).all()
        assert {r.request_key for r in rows} == {"enabled:2026-12", "daily:2026-12-31", "enabled:2027-01"}
        assert {r.month for r in rows} == {"2026-12", "2027-01"}


def test_database_connection_failure_does_not_end_observation_loop(monkeypatch):
    events = {}
    app = SimpleNamespace(state=SimpleNamespace(), dependency_overrides={},
                          include_router=lambda *args, **kwargs: None,
                          on_event=lambda name: lambda callback: events.update({name: callback}))
    attempts = []

    async def to_thread(callback):
        attempts.append(callback)
        if len(attempts) == 1:
            raise RuntimeError("database temporarily unavailable")

    async def sleep(seconds):
        assert seconds == 60
        if len(attempts) == 2:
            raise asyncio.CancelledError

    monkeypatch.setattr(lifecycle.asyncio, "to_thread", to_thread)
    monkeypatch.setattr(lifecycle.asyncio, "sleep", sleep)
    lifecycle.install(app, "/test")

    async def verify():
        await events["startup"]()
        try:
            await app.state.sean_finance_task
        except asyncio.CancelledError:
            pass
        await events["shutdown"]()

    asyncio.run(verify())
    assert attempts == [lifecycle.capture_due, lifecycle.capture_due]
