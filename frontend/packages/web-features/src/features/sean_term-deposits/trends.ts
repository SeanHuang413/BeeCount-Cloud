import type { SeanTermDeposit, SeanTermEvent } from '@beecount/api-client'
import { moneyCents } from './calculations'

export function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function termTrendMonths(today: string) {
  const [year, month] = today.split('-').map(Number)
  return Array.from({ length: 12 }, (_, i) => {
    const start = new Date(year, month - 12 + i, 1)
    const key = localDate(start).slice(0, 7)
    return { month: key, date: i === 11 ? today : localDate(new Date(start.getFullYear(), start.getMonth() + 1, 0)), current: i === 11 }
  })
}

export function termEnd(row: SeanTermDeposit, events: SeanTermEvent[]) {
  if (row.status === 'active' || row.status === 'cancelled') return { date: null, fallback: false }
  const terminal = events.filter(event => event.payload.before?.id === row.id
    && ['renew', 'withdraw', 'early_withdraw'].includes(event.action))
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))[0]
  if (!terminal) return { date: null, fallback: false }
  const recorded = terminal.action === 'renew' ? terminal.payload.after.start_date
    : terminal.payload.interest_income?.date || terminal.payload.interest_date
  if (recorded) return { date: recorded, fallback: false }
  const stamp = new Date(terminal.created_at)
  return { date: Number.isNaN(stamp.valueOf()) ? null : localDate(stamp), fallback: true }
}

export function principalTrend(rows: SeanTermDeposit[], history: Record<string, SeanTermEvent[]>, today: string, currency: string) {
  const renewals = new Map(Object.values(history).flat().filter(event => event.action === 'renew')
    .map(event => [event.payload.after.id, event] as const))
  const usable = rows.filter(row => row.currency === currency && row.status !== 'cancelled')
    .map(row => {
      const renewal = renewals.get(row.id)
      const extra = renewal?.payload.top_up
      const unknown = Boolean((row.parent_id || renewal) && extra == null)
      return { row, end: termEnd(row, history[row.id] || []), unknown,
        investment: unknown ? null : row.parent_id || renewal ? Number(extra) : row.principal }
    })
  return {
    unknownInvestment: usable.filter(item => item.unknown && item.row.start_date <= today
      && item.row.start_date >= `${termTrendMonths(today)[0].month}-01`).length,
    unknown: usable.filter(({ row, end }) => row.status !== 'active' && !end.date).length,
    fallback: usable.filter(({ end }) => end.fallback).length,
    points: termTrendMonths(today).map(point => {
      const entered = usable.filter(({ row }) => row.start_date.slice(0, 7) === point.month && row.start_date <= point.date)
      const investment = entered.some(item => item.unknown) ? null
        : entered.reduce((sum, item) => sum + moneyCents(item.investment!), 0) / 100
      const relevant = usable.filter(({ row }) => row.start_date <= point.date)
      const unknown = relevant.some(({ row, end }) => row.status !== 'active' && !end.date)
      const items = relevant.filter(({ end }) => !end.date || end.date > point.date).map(({ row }) => row)
      return { ...point, value: unknown ? null : items.reduce((sum, row) => sum + moneyCents(row.principal), 0) / 100, items,
        investment, investments: entered.filter(item => item.investment !== 0)
          .map(item => ({ row: item.row, amount: item.investment, renewal: Boolean(item.row.parent_id || renewals.has(item.row.id)) })) }
    }),
  }
}
