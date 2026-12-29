"""Read official social-fund movements from the same ledgers as workspace balances."""
import json
from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import ReadTxProjection, User
from ..routers.read._shared import _visible_workspace_ledgers
from ..time_utils import as_utc
from .assets import observation_zone


def official_activity(db: Session, user: User, currencies: dict[str, str]) -> dict[str, list[dict]]:
    result: dict[str, list[dict]] = defaultdict(list)
    if not currencies:
        return result
    ledgers = _visible_workspace_ledgers(db, current_user=user, is_admin=False)
    owned = [ledger.id for ledger in ledgers if ledger.user_id == user.id]
    tx = ReadTxProjection
    ids = list(currencies)
    query = select(
        tx.ledger_id, tx.sync_id, tx.happened_at, tx.tx_type, tx.amount, tx.note,
        tx.category_name, tx.account_sync_id, tx.from_account_sync_id, tx.to_account_sync_id,
        tx.from_account_name, tx.to_account_name,
    ).where(
        tx.ledger_id.in_(owned),
        (tx.tx_type.in_(("income", "expense")) & tx.account_sync_id.in_(ids))
        | ((tx.tx_type == "transfer") & (tx.from_account_sync_id.in_(ids) | tx.to_account_sync_id.in_(ids))),
    ).order_by(tx.happened_at.desc(), tx.source_change_id.desc(), tx.ledger_id, tx.sync_id)
    zone = observation_zone()
    for row in db.execute(query):
        when = as_utc(row.happened_at)
        cents = int((Decimal(str(row.amount)) * 100).to_integral_value(rounding=ROUND_HALF_UP))
        source, target = row.from_account_sync_id, row.to_account_sync_id
        internal = False
        if row.tx_type == "transfer":
            if source == target:
                continue
            internal = source in currencies and target in currencies and currencies[source] == currencies[target]
            legs = [(source, -cents, "转出", row.to_account_name), (target, cents, "转入", row.from_account_name)]
        else:
            income = row.tx_type == "income"
            legs = [(row.account_sync_id, cents if income else -cents, "收入" if income else "支出", row.category_name)]
        for key, amount, kind, detail in legs:
            if key not in currencies:
                continue
            result[key].append({
                "id": json.dumps([row.ledger_id, row.sync_id, key], separators=(",", ":")),
                "kind": "official", "day": when.astimezone(zone).date().isoformat(),
                "timestamp": when.isoformat(), "cents": amount, "note": row.note or "",
                "label": f"{kind} · {detail}" if detail else kind,
                "internal": internal, "outgoing": kind == "转出",
            })
    return result
