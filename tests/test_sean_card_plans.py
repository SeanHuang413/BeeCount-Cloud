from sqlalchemy import func, select
from test_sean_finance import _login_web, _register, finance  # noqa: F401

from src.models import SyncChange, UserAccountProjection

URL = "/api/v1/sean-finance/card-plans"


def test_private_card_plans(finance):  # noqa: F811
    client, sessions, headers, uid, _ = finance
    with sessions() as db:
        db.add(UserAccountProjection(user_id=uid, sync_id="card", account_type="credit_card",
                                     currency="CNY", initial_balance=-2000))
        db.commit()
        before = db.scalar(select(func.count()).select_from(SyncChange).where(SyncChange.user_id == uid))
    plan = dict(name="loan", start="2026-01", terms=12, paid=2, method="annuity",
                basis="rate", principal=200000, value=45000, upfront=0)
    body = dict(account="card", revision="", currency="CNY", mode="loan", month="2026-03", plans=[plan])

    def post(**changes):
        return client.post(URL, headers=headers, json={**body, **changes})

    assert post(account="cash").status_code == 404
    assert post(account="another-user-card").status_code == 404
    assert post(plans=[dict(plan, paid=13)]).status_code == 422
    assert post(currency="USD").status_code == 409
    saved = post().json()
    assert saved["revision"]
    assert post().status_code == 409
    assert client.get(URL, headers=headers).json() == [saved]
    with sessions() as db:
        db.get(UserAccountProjection, (uid, "card")).account_type = "loan"
        db.commit()
    assert client.get(URL, headers=headers).json() == [saved]
    assert post(revision=saved["revision"], due_day=32).status_code == 422
    saved = post(revision=saved["revision"], due_day=25, corrections={"2026-03": 123}).json()
    assert saved["plans"][0]["paid"] == 2
    assert saved["corrections"] == {"2026-03": 123}
    assert client.get(URL, headers=headers).json() == [saved]
    other = "sean-other-card@example.com"
    _register(client, other)
    h2 = {"Authorization": "Bearer " + _login_web(client, other)["access_token"]}
    assert client.get(URL, headers=h2).json() == []
    assert client.post(URL, headers=h2, json=saved).status_code == 404
    updated = post(mode="mixed", ordinary=123, revision=saved["revision"]).json()
    assert updated["due_day"] == 25
    assert updated["ordinary"] == 123
    assert post(mode="normal", revision=saved["revision"]).status_code == 409
    assert post(corrections={"2026-13": 50}, revision=updated["revision"]).status_code == 422
    assert post(corrections={"2026-04": -1}, revision=updated["revision"]).status_code == 422
    saved = post(mode="mixed", month="2026-04", ordinary=0, corrections={"2026-04": 0},
                 revision=updated["revision"]).json()
    assert saved["ordinary_history"] == {"2026-03": 123, "2026-04": 0}
    assert saved["corrections"] == {"2026-04": 0}
    assert client.get(URL, headers=headers).json() == [saved]
    assert post(mode="normal", revision=saved["revision"]).status_code == 200
    assert client.get(URL, headers=headers).json() == []
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(SyncChange).where(SyncChange.user_id == uid)) == before
        assert db.get(UserAccountProjection, (uid, "card")).initial_balance == -2000
