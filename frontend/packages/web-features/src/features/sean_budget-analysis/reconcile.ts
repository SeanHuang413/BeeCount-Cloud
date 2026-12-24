import { fetchWorkspaceTransactions, readBudgetAnalysis, type BudgetRecord, type WorkspaceCategory,
  type WorkspaceTransaction as Tx } from '@beecount/api-client'
import { prepareReportTransactions } from '../sean_shared/reportData'
import { amount, analyze, shift } from './analysis'
import type { Context } from './BudgetAnalysis'

type Picker = NonNullable<Context['picker']>
export type Receipt = {tx:Tx; record?:BudgetRecord; paid:number; applied:number|null; remaining:number|null}

export function reconcile(income:Tx[], categories:WorkspaceCategory[], records:BudgetRecord[],
  applied:Map<string,number>, uncertain:Set<string>) {
  const cats = new Map(categories.map(c=>[c.id,c]))
  const saved = new Map(records.map(r=>[r.source,r]))
  const pending:Receipt[] = [], done:Receipt[] = [], other:Receipt[] = []
  for (const tx of income) {
    if (tx.tx_type!=='income') continue
    const record = saved.get(tx.id)
    const category = cats.get(tx.category_id || '')
    const paid = amount(tx)
    const known = !record || (record.valid && !!record.month && !uncertain.has(record.month))
    const used = known ? Math.min(paid,applied.get(tx.id) ?? 0) : null
    const row = {tx,record,paid,applied:used,remaining:used===null?null:paid-used}
    // Explicit manual matches count even when the income category is generic.
    const named = (!category || category.kind==='income') && /报销|報銷|reimburs/i.test(category?.name ?? tx.category_name ?? '')
    if (!record && (!named || !paid)) other.push(row)
    else if (row.remaining===0 && paid>0) done.push(row)
    else pending.push(row)
  }
  return {pending,done,other}
}

async function readPeriod(picker:Picker, txType:'income'|'expense', limit:number, active:()=>boolean) {
  const rows:Tx[] = []
  let total = 0
  do {
    const {token,ledgerId,dateFrom,dateTo} = picker
    const size = Math.min(2000,limit-rows.length)
    const page = await fetchWorkspaceTransactions(token,{ledgerId,dateFrom,dateTo,txType,limit:size,offset:rows.length})
    if (!active()) throw Error('cancelled')
    if ((rows.length && total!==page.total) || page.items.length!==Math.min(size,page.total-rows.length))
      throw Error('请刷新后重新核对')
    total = page.total
    rows.push(...page.items)
  } while (rows.length<total && rows.length<limit)
  return {rows,total}
}

export async function loadReceipts(ctx:Context,picker:Picker,active:()=>boolean) {
  const {currency,records,day,current,history,budgets,categories,result} = ctx
  const {rows,total} = await readPeriod(picker,'income',10000,active)
  const prepared = prepareReportTransactions(rows,currency)
  const ids = new Set(prepared.transactions.map(t=>t.id))
  const applied = new Map(result.applied)
  const uncertain = new Set<string>()
  if (ctx.incomplete) uncertain.add(ctx.months[0])
  const months = new Set<string>()
  for (const r of records) {
    if (r.valid && ids.has(r.source) && r.month && r.month!==ctx.months[0]) months.add(r.month)
  }
  // A receipt may settle an earlier budget. Include all competing allocations in that month.
  let left = 10000
  const boundary = (m:string)=>new Date(+m.slice(0,4),+m.slice(5)-1,day).toISOString()
  for (const m of months) {
    if (!active()) throw Error('cancelled')
    if (!left || ctx.incomplete) { uncertain.add(m); continue }
    try {
      const [expenses,allocations] = await Promise.all([
        readPeriod({...picker,dateFrom:boundary(m),dateTo:boundary(shift(m,1))},'expense',left,active),
        readBudgetAnalysis(picker.token,picker.ledgerId,m,m),
      ])
      left-=expenses.rows.length
      const period = prepareReportTransactions(expenses.rows,currency)
      if (expenses.total>expenses.rows.length || period.ignoredCount || period.invalidCount ||
        records.some(r=>r.month===m && ids.has(r.source) && !allocations.some(a=>a.source===r.source && a.revision===r.revision && a.valid))) {
        uncertain.add(m)
        continue
      }
      const actual = analyze([m],day,budgets,categories,period.transactions,allocations,history && {history,current,startMonths:ctx.startMonths})
      actual.applied.forEach((value,id)=>applied.set(id,value))
    } catch { uncertain.add(m) }
  }
  return {...reconcile(prepared.transactions,categories,records,applied,uncertain),total,read:rows.length,
    ignored:prepared.ignoredCount+prepared.invalidCount, uncertain:[...uncertain],ids}
}
