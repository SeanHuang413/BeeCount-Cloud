import type { InvestmentCapture } from '@beecount/api-client'

export function investmentHistory(rows: InvestmentCapture[], account: string, currency: string) {
  return rows.map(row => {
    const accounts = row.data.accounts.filter(a => (account === 'all' || a.id === account) && a.currency === currency)
    const sum = (field: 'market_value' | 'holding_cost' | 'total_gain' | 'calculated_total') => !accounts.length || accounts.some(a => a.review_required || a[field] == null) ? null : accounts.reduce((total, a) => total + Math.round(a[field]! * 100), 0) / 100
    return { month: row.month, captured_at: row.captured_at, market: sum('market_value'), cost: sum('holding_cost'), gain: sum('total_gain'), total: sum('calculated_total'), capture: row }
  })
}

export function investmentChartMonths(points: ReturnType<typeof investmentHistory>, months: number, now: Date | string = new Date()) {
  const anchor = typeof now === 'string' ? new Date(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 1, 1) : now
  return Array.from({ length: months }, (_, i) => {
    const date = new Date(anchor.getFullYear(), anchor.getMonth() - months + 1 + i, 1)
    const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    return points.find(p => p.month === month) || { month, market: null, cost: null, gain: null, total: null }
  })
}

export function investmentPriceCoverage(capture: InvestmentCapture, account: string, currency: string) {
  const positions = capture.data.positions.filter(p => p.quantity > 0 && p.currency === currency && (account === 'all' || p.account_link_id === account))
  const dates = positions.flatMap(p => p.price_date ? [p.price_date] : []).sort()
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: capture.timezone }).format(new Date(capture.captured_at))
  return { oldest: dates[0], latest: dates[dates.length - 1], missing: positions.filter(p => p.current_price == null).length,
    earlier: positions.filter(p => p.price_date && p.price_date < day).length }
}
