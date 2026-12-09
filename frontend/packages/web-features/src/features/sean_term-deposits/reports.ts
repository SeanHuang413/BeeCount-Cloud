import type { SeanTermDeposit, SeanTermInterest } from '@beecount/api-client'
import { moneyCents } from './calculations'

export function maturityWindow(today: string) {
  const [year, month] = today.split('-').map(Number)
  const months = Array.from({ length: 12 }, (_, i) => {
    const date = new Date(year, month - 1 + i, 1)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
  })
  const last = new Date(year, month + 11, 0)
  const end = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`
  return { start: today, end, months }
}

export function maturityDistribution(rows: SeanTermDeposit[], today: string) {
  const { months } = maturityWindow(today)
  return [...new Set(rows.filter(r => r.status === 'active').map(r => r.currency))].sort().map(currency => ({ currency, months: months.map(month => {
    const items = rows.filter(r => r.currency === currency && r.status === 'active' && r.maturity_date >= today && r.maturity_date.slice(0, 7) === month)
    return { month, principal: items.reduce((v, r) => v + moneyCents(r.principal), 0) / 100,
      interest: items.reduce((v, r) => v + moneyCents(r.expected_interest ?? 0), 0) / 100,
      unconfirmed: items.filter(r => r.expected_interest == null).length, review: items.filter(r => r.review_required).length, items }
  }) }))
}

export function summarizeInterest(items: SeanTermInterest[]) {
  return [...new Set(items.map(r => r.currency))].sort().map(currency => {
    const rows = items.filter(r => r.currency === currency)
    const sum = (status: string) => rows.filter(r => r.status === status).reduce((v, r) => v + moneyCents(r.amount), 0) / 100
    return { currency, matched: sum('matched'), manual: sum('manual'), review: rows.filter(r => !['matched', 'manual'].includes(r.status)).length }
  })
}
