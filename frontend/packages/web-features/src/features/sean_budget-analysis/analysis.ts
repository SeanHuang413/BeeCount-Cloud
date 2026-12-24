import type { BudgetHistory, BudgetRecord, ReadBudget, WorkspaceCategory, WorkspaceTransaction as Tx } from '@beecount/api-client'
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
export type Credit = { source:string; label:string; received?:string; value:number }
export type Line = { estimated?: boolean; credits?:Credit[]; id: string; name: string; limit: number; spent: number; offset: number; txs: Tx[]; nested: boolean }
export function combine(lines: Line[]): Line {
  return lines.reduce<Line & {credits:Credit[]}>((a, r) => {
    a.spent += r.spent
    a.offset += r.offset
    a.limit += r.limit
    a.txs.push(...r.txs)
    a.credits.push(...(r.credits ?? []))
    return a
  }, { ...lines[0], credits: [] as Credit[], spent: 0, limit: 0, offset: 0, txs: [] as Tx[] })
}

export type Timeline = { history: BudgetHistory; current: string; startMonths?: ReadonlyMap<string,string> }

type PlannedBudget = ReadBudget & {estimated?: boolean}

export function planFor(month: string, day: number, budgets: ReadBudget[], timeline?: Timeline, archived=false): PlannedBudget[] {
  const totalStart = timeline?.startMonths?.get('total')
  const startFor = (b: ReadBudget) => b.type === 'category'
    ? timeline?.startMonths?.get('category:'+b.category_id) ?? totalStart
    : b.type === 'total' ? totalStart : undefined
  const active = (b: ReadBudget) => {
    const dates = timeline?.startMonths
    const end = (b.type === 'category' ? dates?.get('end:category:'+b.category_id) : undefined)
      ?? dates?.get('end:total')
    return (startFor(b) ?? '') <= month && (!end || month <= end)
  }
  if (!timeline || month >= timeline.current) return budgets.filter(b => active(b) && monthly(b))
  const candidates = new Map(budgets.map(b=>[b.id,b]))
  if (archived) {
    for (const [id,events] of Object.entries(timeline.history)) {
      if (candidates.has(id) || !events[events.length-1]?.deleted) continue
      candidates.set(id,{id,type:'',enabled:false,amount:0,period:'monthly',start_day:day,last_change_id:0})
    }
  }
  const estimates = new Map<string,ReadBudget>()
  const unique = new Map<string,PlannedBudget>()
  for (const b of candidates.values()) {
    const versions = Object.prototype.hasOwnProperty.call(timeline.history, b.id) ? timeline.history[b.id] : []
    const start = b.type ? startFor(b) : undefined
    // Events arrive in sync order. The last applicable edit sets the whole period.
    for (let i = versions.length - 1; i >= 0; i--) {
      const version = versions[i]
      const recorded = periodLabel(new Date(version.at), day) <= month
      if (recorded || (i === 0 && start && month < timeline.current)) {
        const type = version.type || b.type
        const category_id = type==='category' ? version.category_id ?? b.category_id : null
        const row = {...b, amount:version.amount, period:version.period, enabled:version.enabled,
          type, category_id, category_name:category_id===b.category_id ? b.category_name : null}
        if (!active(row)) break
        const key = type==='total' ? 'total' : 'category:'+category_id
        const target = recorded ? unique : estimates
        if (!version.deleted && (type==='total' || category_id) && (target.get(key)?.id ?? '') < b.id) {
          if (recorded || monthly(row)) target.set(key,row)
        }
        break
      }
    }
  }
  for (const [key,row] of estimates) {
    if (!unique.has(key)) unique.set(key,{...row, estimated:true})
  }
  return Array.from(unique.values()).filter(monthly)
}

export function analyze(months: string[], day: number, budgets: ReadBudget[], categories: WorkspaceCategory[],
  transactions: Tx[], records: BudgetRecord[], timeline?: Timeline) {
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
  const periods = months.map(month => {
    const plan = planFor(month, day, budgets, timeline, true)
    const total = plan.find(b => b.type === 'total')
    const rows = new Map<string, Line>()
    for (const b of plan) {
      if (b.type !== 'category' || !b.category_id) continue
      const id = b.category_id
      rows.set(id, { id, estimated:b.estimated, name: b.category_name || cats.get(id)?.name || (timeline?.history[b.id]?.some(v=>v.deleted) ? '已删除分类' : id), limit: cents(b.amount),
        spent: 0, offset: 0, txs: [], nested: false })
    }
    const parent = (id: string) => {
      const parentId = cats.get(id)?.parent_sync_id
      return parentId && parentId!==id ? rows.get(parentId) : undefined
    }
    for (const line of rows.values()) line.nested = !!parent(line.id)
    const txs = byMonth.get(month) ?? []
    const expenses = !total && !rows.size ? [] : txs.filter(t => t.tx_type === 'expense' && !t.exclude_from_budget)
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
    const credits:Credit[] = []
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
        const record = manual.get(source)!
        const item = {source,label:record.label || '报销收入',received:record.received,value:used}
        credits.push(item)
        ;(bucket.credits ??= []).push(item)
        bucket.offset += used
        const top = parent(bucket.id)
        if (top) {
          top.offset += used
          ;(top.credits ??= []).push(item)
        }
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
    // Reserve explicitly assigned child credits before distributing flexible parent credits.
    const parts = Array.from(manual.values()).filter(r=>r.valid && r.month===month)
      .sort((a,b)=>a.saved.localeCompare(b.saved) || a.source.localeCompare(b.source))
      .flatMap(r=>(r.parts ?? []).map(p=>({...p,source:r.source})))
    parts.sort((a,b)=>Number(!!parent(b.category))-Number(!!parent(a.category)))
    for (const p of parts) credit(p.source,p.category,p.value)
    const lines = Array.from(rows.values())
    const root = combine(lines.filter(r => !r.nested))
    const spend = (list: Tx[]) => list.reduce((v, t) => v + amount(t), 0)
    const summary: Line = {estimated:total ? !!total.estimated : lines.some(r=>!r.nested && r.estimated), id: '', name: month, credits, limit: total ? cents(total.amount) : root.limit,
      spent: total ? spend(expenses) : root.spent, offset, txs: total ? expenses : root.txs, nested: false}
    return {month, estimated: plan.some(b => b.estimated), lines, summary, uncovered, outside: spend(uncovered), gross: spend(expenses), total: !!total}
  })
  const ids = new Set(periods.flatMap(p => p.lines.map(l => l.id)))
  const lines = Array.from(ids, id => combine(periods.flatMap(p => p.lines.filter(l => l.id === id))))
  return { periods, lines, summary: combine(periods.map(p => p.summary)), applied, sources }
}
