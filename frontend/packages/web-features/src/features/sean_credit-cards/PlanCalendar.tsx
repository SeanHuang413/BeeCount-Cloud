import { RecordIcon } from '../sean_shared/RecordIcon'
import { useState } from 'react'
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@beecount/ui'
import type { AnalyzedCard } from './analysis'
import { money, shift } from './plans'

export function PlanCalendar({cards,start,currency}:{cards:AnalyzedCard[];start:string;currency:string}) {
  const [open,set]=useState(false)
  const [months,range]=useState(12)
  const [limit,show]=useState(24)
  const groups=new Map<string,{account:AnalyzedCard["account"];name:string;amount:number}[]>()
  if(open) for(const card of cards) for(const r of card.plan?.pending??[]) {
    if(r.unknown || r.month<start || (months && r.month>=shift(start,months))) continue
    const list=groups.get(r.month)??[]
    list.push({account:card.account,name:card.account.name+' · '+r.name,amount:r.amount})
    groups.set(r.month,list)
  }
  return <>
    <Button size="sm" variant="outline" className="mt-2" onClick={()=>set(true)}>还款计划</Button>
    <Dialog open={open} onOpenChange={set}>
      <DialogContent className="flex max-h-[85dvh] w-[95vw] max-w-lg flex-col overflow-hidden p-4">
        <DialogTitle>每月分期 · {currency}</DialogTitle>
        <DialogDescription>仅列未结分期。账单部分还款时，分期仍列计划金额。</DialogDescription>
        {cards.some(c=>c.plan?.pending.some(r=>r.unknown && r.month>=start)) && <p className="text-xs">待核对的月份已排除。</p>}
        <select className="h-10 rounded-lg border bg-background px-2" aria-label="计划范围" value={months} onChange={e=>{range(+e.target.value);show(24)}}>
          {[6,12,24,0].map(n=><option key={n} value={n}>{n?'含本月 '+n+' 个月':'全部剩余月份'}</option>)}
        </select>
        <div className="min-h-0 overflow-y-auto overscroll-contain text-sm tabular-nums">
          {!groups.size && <p>期间内没有分期计划</p>}
          {[...groups.keys()].sort().slice(0,limit).map(m=>{
            const list=groups.get(m)!
            return <details key={m} className="border-t py-3">
              <summary className="cursor-pointer">{m} · {list.length} 笔 <b className="float-right text-expense">{money(list.reduce((s,r)=>s+r.amount,0))}</b></summary>
              {list.map((r,i)=><p key={i} className="mt-2 flex justify-between gap-2"><span className="break-all"><RecordIcon kind="credit" account={r.account} />{r.name}</span><span className="text-expense">{money(r.amount)}</span></p>)}
            </details>
          })}
          {groups.size>limit && <Button onClick={()=>show(limit+24)}>再看 24 个月</Button>}
        </div>
      </DialogContent>
    </Dialog>
  </>
}
