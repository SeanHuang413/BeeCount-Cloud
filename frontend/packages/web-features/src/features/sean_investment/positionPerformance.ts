import type { InvestmentPosition } from '@beecount/api-client'

type PerformanceInput = Pick<InvestmentPosition, 'quantity' | 'holding_cost' | 'realized_gain' | 'dividends' | 'extra_fees' | 'total_gain'>

// Keep the moving-average cost pool intact; only derive the cumulative display.
export function positionPerformance(row: PerformanceInput) {
  const costCents = Math.round(row.holding_cost * 100) - Math.round(row.realized_gain * 100)
    - Math.round(row.dividends * 100) + Math.round(row.extra_fees * 100)
  const dilutedCost = costCents / 100
  return {
    gain: row.total_gain,
    dilutedCost,
    dilutedPrice: row.quantity > 0 ? dilutedCost / row.quantity : null,
    percent: row.quantity > 0 && costCents > 0 && row.total_gain != null
      ? Number((row.total_gain / dilutedCost * 100).toFixed(2)) : null,
  }
}

export const positionPerformanceHelp = '累计盈亏与投资总览一致：剩余持仓浮动盈亏＋累计卖出盈亏＋净分红－独立费用。摊薄成本＝剩余持仓成本－累计卖出盈亏－净分红＋独立费用；摊薄成本价＝摊薄成本÷持有数量，盈亏比例＝累计盈亏÷摊薄成本。摊薄成本不大于零或已清仓时不计算比例。保留该品种全部已登记历史，清仓后再买入不重置；参考价由手动维护，不预扣尚未发生的卖出费用。累计分红为全部有效分红扣费后的净额，包含现金分红和红利再投，不含送股、拆股；已计入累计盈亏，不能重复相加。'
