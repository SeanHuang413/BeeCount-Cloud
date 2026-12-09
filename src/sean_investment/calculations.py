"""Moving-average accounting, entirely separate from official ledger writes."""
from decimal import ROUND_HALF_UP, Decimal, localcontext

from fastapi import HTTPException

from ..time_utils import as_utc


def money(value) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def goal_progress(completed: Decimal, target: Decimal | None) -> dict | None:
    if target is None:
        return None
    percent = (completed / target * 100).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    met = completed >= target
    if not met and percent >= 100:
        percent = Decimal("99.99")
    return {"target": float(target), "completed": float(completed), "remaining": float(max(target - completed, Decimal(0))),
            "percent": float(percent), "met": met}


def calculate(trades: list, current_price: Decimal | None, target_amount: Decimal | None = None,
              target_quantity: Decimal | None = None) -> dict:
    quantity, cost, realized, dividends, extra_fees, buy_outflow, buy_quantity = (Decimal(0) for _ in range(7))
    cash_flows = []
    with localcontext() as ctx:
        ctx.prec = 60
        for trade in sorted(trades, key=lambda t: (as_utc(t.happened_at), as_utc(t.created_at), t.id)):
            if trade.deleted:
                continue
            gross = money(trade.quantity * trade.unit_price)
            if gross > Decimal("999999999999999999.99"):
                raise HTTPException(422, "成交金额过大，请核对价格和数量")
            if trade.action in {"buy", "rights"}:
                outflow = gross + trade.fee
                quantity += trade.quantity
                cost += outflow
                buy_outflow += outflow
                buy_quantity += trade.quantity
                cash = -outflow
            elif trade.action in {"bonus", "split", "reinvest"}:
                if quantity <= 0:
                    raise HTTPException(409, "特殊份额变动之前必须有持仓，请先补录买入")
                if trade.action == "split":
                    quantity = trade.quantity
                else:
                    quantity += trade.quantity
                if quantity > Decimal("9999999999999999.99999999"):
                    raise HTTPException(422, "变动后的份额过大")
                if trade.action == "reinvest":
                    net = trade.cash_amount - trade.fee
                    dividends += net
                    cost += net
                cash = Decimal(0)
            elif trade.action == "sell":
                if trade.quantity > quantity:
                    raise HTTPException(409, "卖出数量超过此前持仓，请先补录更早的买入记录；修改或删除也不能使历史持仓为负")
                removed = cost if trade.quantity == quantity else money(cost * trade.quantity / quantity)
                quantity -= trade.quantity
                cost -= removed
                cash = gross - trade.fee
                realized += cash - removed
            elif trade.action == "dividend":
                cash = trade.cash_amount - trade.fee
                dividends += cash
            else:
                cash = -trade.cash_amount
                extra_fees += trade.cash_amount
            cash_flows.append((as_utc(trade.happened_at), cash))
        market = money(quantity * current_price) if current_price is not None else Decimal(0) if not quantity else None
        if market is not None and market > Decimal("999999999999999999.99"):
            raise HTTPException(422, "持仓市值过大，请核对数量和现价")
        unrealized = market - cost if market is not None else None
        return {"quantity": float(quantity), "holding_cost": float(cost),
                "average_cost": float((cost / quantity).quantize(Decimal("0.00000001"), rounding=ROUND_HALF_UP)) if quantity else None,
                "market_value": float(market) if market is not None else None,
                "unrealized_gain": float(unrealized) if unrealized is not None else None,
                "unrealized_percent": float((unrealized / cost * 100).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)) if cost and unrealized is not None else None,
                "realized_gain": float(realized), "dividends": float(dividends), "extra_fees": float(extra_fees),
                "buy_outflow": float(buy_outflow),
                "buy_quantity": float(buy_quantity),
                "goal_progress": {"amount": goal_progress(cost, target_amount),
                                  "quantity": goal_progress(quantity, target_quantity)},
                "total_gain": float(unrealized + realized + dividends - extra_fees) if unrealized is not None else None,
                "cash_flows": cash_flows}
