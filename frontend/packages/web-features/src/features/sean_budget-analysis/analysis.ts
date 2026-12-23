import type { BudgetRecord, ReadBudget, WorkspaceCategory, WorkspaceTransaction as Tx } from '@beecount/api-client'
import { periodLabel } from '../../lib/budgetUsage'

export const cents = (value: number) => Math.round((Math.abs(value) + Number.EPSILON) * 100)
export const amount = (tx: Tx) => cents(tx.native_amount ?? tx.amount)
export const shift = (key: string, by: number) => {
  const [year, month] = key.split('-').map(Number)
  return periodLabel(new Date(year, month - 1 + by, 1), 1)
}
export function monthsFor(mode: string, key: string, current: string) {
  const start = mode === '年' ? key.slice(0, 4) + '-01' : mode === '近12个月' ? shift(current, -11) : key
  return Array.from({length: mode === '月' ? 1 : 12}, (_, i) => shift(start, i)).filter(m => m <= current)
}
export const monthly = (b: ReadBudget) => b.enabled && (!b.period || b.period === 'monthly')
export type Line = { id: string; name: string; limit: number; spent: number; offset: number; txs: Tx[]; nested: boolean }
export function combine(lines: Line[]): Line {
  return lines.reduce((a, r) => {
    a.spent += r.spent
    a.offset += r.offset
    a.limit += r.limit
    a.txs.push(...r.txs)
    return a
  }, { ...lines[0], spent: 0, limit: 0, offset: 0, txs: [] as Tx[] })
}

export function analyze(months: string[], day: number, budgets: ReadBudget[], categories: WorkspaceCategory[],
  transactions: Tx[], records: BudgetRecord[]) {
  const cats = new Map(categories.map(c => [c.id, c]))
  const manual = new Map(records.filter(r => r.kind === 'allocation').map(r => [r.source, r]))
  const applied = new Map<string, number>()
  const sources = new Map<string, { source: string; target: string; value: number; month: string }[]>()
  const byMonth = new Map<string, Tx[]>()
  for (const tx of transactions) {
    const key = periodLabel(new Date(tx.happened_at), day)
    if (!byMonth.has(key)) byMonth.set(key, [])
    byMonth.get(key)!.push(tx)
  }
  const plan = budgets.filter(monthly)
  const periods = months.map(month => {
    const total = plan.find(b => b.type === 'total')
    const rows = new Map<string, Line>()
    for (const b of plan) {
      if (b.type !== 'category' || !b.category_id) continue
      const id = b.category_id
      rows.set(id, { id, name: b.category_name || cats.get(id)?.name || id, limit: cents(b.amount),
        spent: 0, offset: 0, txs: [], nested: false })
    }
    const parent = (id: string) => rows.get(cats.get(id)?.parent_sync_id || '')
    for (const line of rows.values()) line.nested = !!parent(line.id)
    const txs = byMonth.get(month) ?? []
    const expenses = txs.filter(t => t.tx_type === 'expense' && !t.exclude_from_budget)
    const uncovered: Tx[] = []
    const balances = new Map<string, number>()
    for (const tx of expenses) {
      const id = tx.category_id || ''
      const own = rows.get(id), top = parent(id)
      if (!own && !top) uncovered.push(tx)
      for (const r of new Set([own, top])) {
        if (r) { r.spent += amount(tx); r.txs.push(tx) }
      }
      const bucket = own || top
      if (bucket) balances.set(bucket.id, (balances.get(bucket.id) || 0) + amount(tx))
    }

    // Each cent is consumed once. A parent and its child can both display the same credit.
    let offset = 0
    function credit(source: string, target: string, requested: number) {
      let rest = requested
      const row = rows.get(target)
      if (!row) return
      const buckets = [row, ...Array.from(rows.values()).filter(r => parent(r.id) === row)]
      for (const bucket of buckets) {
        const balance = balances.get(bucket.id) ?? 0
        const used = Math.min(rest, balance)
        if (!used) continue
        balances.set(bucket.id, balance - used)
        bucket.offset += used
        const top = parent(bucket.id)
        if (top) top.offset += used
        rest -= used
        offset += used
        if (!rest) break
      }
      const value = requested - rest
      if (!value) return
      applied.set(source, (applied.get(source) || 0) + value)
      if (!sources.has(month)) sources.set(month, [])
      sources.get(month)!.push({source, target: row.name, month, value})
    }
    for (const r of Array.from(manual.values()).sort((a,b) => a.saved.localeCompare(b.saved) || a.source.localeCompare(b.source))) {
      if (r.valid && r.month === month) for (const p of r.parts ?? []) credit(r.source, p.category, p.value)
    }
    const lines = Array.from(rows.values())
    const root = combine(lines.filter(r => !r.nested))
    const spend = (list: Tx[]) => list.reduce((v, t) => v + amount(t), 0)
    const summary: Line = {id: '', name: month, limit: total ? cents(total.amount) : root.limit,
      spent: total ? spend(expenses) : root.spent, offset, txs: total ? expenses : root.txs, nested: false}
    return {month, lines, summary, uncovered, outside: spend(uncovered), gross: spend(expenses), total: !!total}
  })
  const ids = new Set(periods.flatMap(p => p.lines.map(l => l.id)))
  const lines = Array.from(ids, id => combine(periods.flatMap(p => p.lines.filter(l => l.id === id))))
  return { periods, lines, summary: combine(periods.map(p => p.summary)), applied, sources }
}
