import { RecordIcon } from '../sean_shared/RecordIcon'
import { ChevronRight } from 'lucide-react'
import type { AnalyzedCard } from './analysis'
import { methods, money } from './plans'

export function PlanRows({plan,open}:{plan:NonNullable<AnalyzedCard['plan']>;open:(index:number)=>void}) {
  const items=plan.progress.map(({plan:p,paid,uncertain,rows},index)=>{
    const row=rows.find(r=>r.month===plan.month)
    const closed=paid===p.terms
    const status=closed?'已结清':!row?'本期无应还':row.unbilled?'未出账':row.partialBill?'账单部分还款':row.unknown?'待核对':
      row.manual?'手动已还':row.paid===row.amount?(row.byBill?'随账单还清':'已还清'):row.paid?'部分还款':'待还款'
    const remainingPrincipal = !plan.loanCycles || p.method==='fixed' || uncertain || !rows.length ||
      rows.some(r=>r.paid>0 && r.paid<r.amount) ? null :
      rows.reduce((sum,r)=>sum+(r.paid===r.amount?0:r.principal),0)
    const button=<button key={index} onClick={()=>open(index)}
      className="block w-full min-w-0 rounded-lg px-2 py-2 text-left hover:bg-muted focus-visible:ring-2">
      <span className="flex items-center gap-1.5">
        <strong className="min-w-0 flex-1 truncate text-sm" title={p.name}><RecordIcon kind="plan" />{p.name}</strong>
        {row && <b className="break-all text-sm text-expense">{money(row.amount)}</b>}
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground"/>
      </span>
      <span className="mt-1 flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
        <span>{methods[p.method].split(' / ')[0]} · 已还 {paid}/{p.terms}
          {!closed && (uncertain ? ' · '+uncertain+' 期待核对' : ' · 剩 '+(p.terms-paid)+' 期')}</span>
        <span className={row?.paid?'text-income':''}>{status}{row?.inferred?' · 推算':''}</span>
      </span>
      {!closed && remainingPrincipal!==null && <span className="mt-1 block text-xs text-muted-foreground">
        计划剩余本金 {money(remainingPrincipal)}
      </span>}
      {!closed && <span className="mt-1.5 block h-1 overflow-hidden rounded bg-muted">
        <span className="block h-full rounded bg-primary" style={{width:paid/p.terms*100+'%'}}/>
      </span>}
    </button>
    return {closed,button}
  })
  const closed=items.filter(i=>i.closed)
  const overdue=plan.pending.filter(r=>plan.pastDueMonths.has(r.month))
  const latest=plan.progress.flatMap(p=>p.rows).filter(r=>r.parts.length).sort((a,b)=>b.month.localeCompare(a.month))[0]
  return <div className="divide-y rounded-lg bg-muted/40">
    {items.filter(i=>!i.closed).map(i=>i.button)}
    {plan.loanCycles && latest && <p className="p-2 text-xs">最近匹配 {latest.month} · 第 {latest.index} 期 · 已还 {money(latest.paid)}</p>}
    {plan.loanCycles && overdue.length>0 && <p className="p-2 text-xs text-destructive">
      {overdue[0].month} 第 {overdue[0].index} 期 · {overdue[0].unknown?'流水不全或币种不符':(overdue[0].paid?'部分还款':'未足额匹配')+'，差额 '+money(overdue[0].amount)}
      {overdue.length>1 && ' · 共 '+overdue.length+' 期待核对'}
    </p>}
    {closed.length>0 && <details>
      <summary className="cursor-pointer p-2 text-xs text-muted-foreground">已结清 · {closed.length} 笔</summary>
      {closed.map(i=>i.button)}
    </details>}
  </div>
}
