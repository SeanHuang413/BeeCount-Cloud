import type { WorkspaceTransaction as Tx } from '@beecount/api-client'
import { monthKey } from '../sean_finance/format'
import { localReportDay } from '../sean_shared/reportData'

export function dashboardPeriod(month: string, annual: boolean, now: Date, aligned: boolean) {
  const [year, m] = month.split('-').map(Number)
  const start = new Date(year, annual ? 0 : m - 1, 1)
  const next = annual ? new Date(year + 1, 0, 1) : new Date(year, m, 1)
  const current = now >= start && now < next
  const end = current ? now : next
  const previous = annual ? new Date(year - 1, 0, 1) : new Date(year, m - 2, 1)
  let comparisonEnd = start
  if (current && aligned) {
    const y = previous.getFullYear()
    const target = annual ? now.getMonth() : previous.getMonth()
    comparisonEnd = now.getDate() > new Date(y, target + 1, 0).getDate()
      ? new Date(y, target + 1, 1)
      : new Date(y, target, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds())
  }
  const months = Array.from({ length: 12 }, (_, i) => monthKey(new Date(year, annual ? i : m - 12 + i, 1)))
  const last = current ? now : new Date(next.getTime() - 1)
  const from = annual ? previous : new Date(year, m - 12, 1)
  return { year, annual, current, start, end, previous, comparisonEnd, months,
    lastDay: localReportDay(last), bucket: monthKey(last), priorBucket: monthKey(new Date(start.getTime() - 1)),
    range: { dateFrom: from.toISOString(), dateTo: end.toISOString() } }
}

export type Period = ReturnType<typeof dashboardPeriod>
const sum = (tx: Tx[]) => tx.reduce((n, row) => n + Math.round((row.native_amount ?? row.amount) * 100), 0) / 100
function totals(rows: Tx[]) {
  const incomes = rows.filter(t => t.tx_type === 'income')
  const expenses = rows.filter(t => t.tx_type === 'expense')
  const income = sum(incomes)
  const expense = sum(expenses)
  const net = Math.round((income - expense) * 100) / 100
  return { income, expense, net, rate: income ? Math.round(10000 * net / income) / 100 : null, incomes, expenses, rows }
}

function ranking(rows: Tx[]) {
  const groups = new Map<string, Tx[]>()
  for (const row of rows) {
    const label = row.category_name?.trim() || '未分类'
    const key = row.category_id || 'name:' + label
    const list = groups.get(key) ?? []
    list.push(row)
    groups.set(key, list)
  }
  return Array.from(groups, ([id, items]) => ({ id, label: items[0].category_name || '未分类', items, amount: sum(items) }))
    .sort((a, b) => b.amount - a.amount)
}

export function analyzePeriod(data: Tx[], p: Period, truncated: boolean) {
  const rows = data.filter(t => t.tx_type !== 'transfer' && !t.exclude_from_stats && new Date(t.happened_at) < p.end)
  const selected = rows.filter(t => new Date(t.happened_at) >= p.start)
  const summary = totals(selected)
  const before = truncated ? null : totals(rows.filter(t => {
    const date = new Date(t.happened_at)
    return date >= p.previous && date < p.comparisonEnd
  }))
  const byMonth = new Map<string, Tx[]>()
  for (const tx of rows) {
    const key = monthKey(new Date(tx.happened_at))
    const items = byMonth.get(key) ?? []
    items.push(tx)
    byMonth.set(key, items)
  }
  const cutoff = truncated ? localReportDay(data[data.length - 1]?.happened_at).slice(0, 7) || p.bucket : ''
  const trend = p.months.map(bucket => {
    const available = bucket <= p.bucket && bucket > cutoff
    const s = totals(byMonth.get(bucket) ?? [])
    return { bucket, income: available ? s.income : null, expense: available ? s.expense : null,
      net: available ? s.net : null, items: s.rows }
  })
  const elapsed = trend.filter(m => m.income !== null && m.bucket.slice(0, 4) === String(p.year))
  function top(field: 'income' | 'expense' | 'net') {
    return [...elapsed].sort((a, b) => b[field]! - a[field]!)[0]
  }
  return { ...summary, before, trend, expensesRank: ranking(summary.expenses), incomesRank: ranking(summary.incomes),
    elapsed: elapsed.length, maxIncome: top('income'), maxExpense: top('expense'), maxNet: top('net'),
    largest: [...summary.expenses].sort((a, b) => (b.native_amount ?? b.amount) - (a.native_amount ?? a.amount))[0] }
}
