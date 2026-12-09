import type { InvestmentPosition } from '@beecount/api-client'
import { financeMoney } from '../sean_finance/format'

export const amount = (value: number | null | undefined, currency: string) => value == null ? '待核对' : financeMoney(value, currency)
export const units = (value: number | null | undefined) => value == null ? '—' : value.toLocaleString('zh-CN', { maximumFractionDigits: 8 })
export const gainColor = (value: number | null | undefined) => value == null || value === 0 ? '' : value > 0 ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'
export { kindNames } from './kinds'
export const actionNames = { buy: '买入', sell: '卖出', dividend: '分红', fee: '独立费用', bonus: '送股', split: '拆股／合股', rights: '配股', reinvest: '红利再投' }
export const tradeActionColors = {
  bonus: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-400',
  split: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  rights: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-400',
  reinvest: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  buy: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400',
  sell: 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400',
  dividend: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  fee: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
}

export function investmentDateRange(mode: 'all' | 'day' | 'range', start: string, end: string) {
  if (mode === 'all') return {}
  const parse = (key: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
    if (!match) throw new Error('请选择有效日期。')
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    if (date.getFullYear() !== Number(match[1]) || date.getMonth() !== Number(match[2]) - 1 || date.getDate() !== Number(match[3])) throw new Error('请选择有效日期。')
    return date
  }
  const from = parse(start), last = parse(mode === 'day' ? start : end)
  if (from > last) throw new Error('结束日期不能早于开始日期。')
  const next = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1)
  return { date_from: from.toISOString(), date_to: next.toISOString() }
}
export function localInput(date = new Date()) {
  return new Date(date.valueOf() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function groupInvestments(positions: InvestmentPosition[]) {
  const groups = new Map<string, { label: string; currency: string; cost: number; market: number; realized: number; dividends: number; fees: number; count: number; missing: number }>()
  for (const row of positions) {
    const key = `${row.label || '未分类'}:${row.currency}`
    const group = groups.get(key) || { label: row.label || '未分类', currency: row.currency, cost: 0, market: 0, realized: 0, dividends: 0, fees: 0, count: 0, missing: 0 }
    group.cost += row.holding_cost; group.realized += row.realized_gain; group.dividends += row.dividends; group.fees += row.extra_fees
    if (row.quantity > 0) group.count++
    if (row.market_value == null) group.missing++
    else group.market += row.market_value
    groups.set(key, group)
  }
  return [...groups.values()].map(g => ({ ...g, cost: Math.round(g.cost * 100) / 100,
    market: g.missing ? null : Math.round(g.market * 100) / 100,
    gain: g.missing ? null : Math.round((g.market - g.cost + g.realized + g.dividends - g.fees) * 100) / 100 }))
}
