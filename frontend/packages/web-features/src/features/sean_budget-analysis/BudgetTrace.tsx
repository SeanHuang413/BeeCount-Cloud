import { BudgetIcon } from './BudgetIcons'
import { useState } from 'react'
import { amount, combine, type analyze, type Line } from './analysis'

type Period = ReturnType<typeof analyze>['periods'][number]
export type Trace = {title:string; rows:{month:string; line:Line}[]; note?:string; direct?:boolean}

export function traceRows(periods:Period[], id:string) {
  return periods.flatMap(p=>{
    const line = id ? p.lines.find(r=>r.id===id) : p.summary
    return line && line.limit ? [{month:p.month,line}] : []
  }).reverse()
}

type Props = {trace:Trace; net:boolean; money:(n:number)=>string; close:()=>void; incomplete?:boolean}
export function BudgetTrace({trace, net, money, close, incomplete}:Props) {
  const [selected,select] = useState(trace.direct ? trace.rows[0] : undefined)
  const [query,setQuery] = useState('')
  const [largest,setLargest] = useState(false)
  const total = selected?.line ?? combine(trace.rows.map(r=>r.line))
  const amounts = (r:Line) => [r.limit,r.spent,r.offset,r.limit-r.spent+(net?r.offset:0)]
  const labels = ['预算','支出',net?'报销':'报销未抵扣','结余']
  const cell = (r:Line) => amounts(r).map((v,i)=>
    <span key={i} className={'min-w-0 break-all '+(i===3?'font-semibold ':'')+(v<0?'text-expense':'')}>{money(v)}</span>)
  const txs = selected?.line.txs.filter(t=>!query || t.note?.includes(query)).sort((a,b)=>
    largest ? amount(b)-amount(a) : Date.parse(b.happened_at)-Date.parse(a.happened_at)) ?? []
  const credits = new Map<string,{value:number;label:string;received?:string}>()
  for (const c of selected?.line.credits ?? []) {
    credits.set(c.source,{...c,value:c.value+(credits.get(c.source)?.value ?? 0)})
  }
  const grid = 'grid grid-cols-4 gap-1 text-right'
  return <dialog ref={d=>{if(d && !d.open)d.showModal()}} onCancel={close} aria-label="预算明细"
    className="w-[min(96vw,680px)] max-w-none rounded-xl bg-card p-0 text-sm text-foreground backdrop:bg-black/40">
    <div className="flex max-h-[85dvh] flex-col gap-2 p-3 tabular-nums md:p-5">
      <header className="flex items-center gap-2">
        {selected && !trace.direct && <button className="shrink-0 py-2" onClick={()=>{select(undefined);setQuery('')}}>‹ 返回</button>}
        <strong className="min-w-0 flex-1 truncate"><BudgetIcon id={trace.rows[0]?.line.id?.replace(/^id:/,'')}/>{trace.title} {selected?.month}</strong>
        <button className="shrink-0 p-2" onClick={close}>关闭</button>
      </header>
      {incomplete && <p className="text-xs">数据不完整，仅显示已读取记录。</p>}
      {!trace.direct && <>
        {!selected && trace.note && <p className="text-xs text-muted-foreground">{trace.note}</p>}
        <div className={grid+' rounded-md bg-muted p-2 text-xs'}>
          {labels.map(l=><span key={l} className="text-muted-foreground">{l}</span>)}
          {cell(total)}
        </div>
      </>}
      {!selected ? <div className="divide-y overflow-y-auto overscroll-contain">
        {trace.rows.map(({month,line})=><button key={month} className="block w-full rounded px-2 py-2 text-left hover:bg-muted"
          onClick={()=>select({month,line})}>
          <span className="mb-1 flex justify-between font-medium">{month}<span className="text-xs text-muted-foreground">{line.txs.length} 笔支出 ›</span></span>
          <span className={grid+' text-xs md:text-sm'}>{cell(line)}</span>
        </button>)}
        {!trace.rows.length && <p>该期间没有生效的预算。</p>}
      </div> : <>
        <div className="flex gap-2">
          <input placeholder="搜索支出备注" className="min-w-0 flex-1 rounded border bg-background p-2" value={query} onChange={e=>setQuery(e.target.value)}/>
          <button onClick={()=>setLargest(!largest)}>{largest?'金额优先':'最新优先'} ⇅</button>
        </div>
        <div className="divide-y overflow-y-auto overscroll-contain">
          {Array.from(credits,([id,c])=><div key={id} className="flex justify-between gap-2 py-2">
            <span className="break-all">{c.label}<small className="block text-muted-foreground">报销{c.received && ' · '+new Date(c.received).toLocaleDateString()}</small></span>
            <strong className="shrink-0 text-income">{money(c.value)}</strong>
          </div>)}
          <p className="py-2 text-xs text-muted-foreground">{query?'匹配支出':'支出'} {txs.length} 笔 · {money(txs.reduce((n,t)=>n+amount(t),0))}</p>
          {txs.map(t=><div key={t.id} className="flex justify-between gap-2 py-2">
            <span className="break-all"><BudgetIcon id={t.category_id}/>{t.note || t.category_name || '未分类'}<small className="block text-muted-foreground">{new Date(t.happened_at).toLocaleDateString()}{t.account_name && ' · '+t.account_name}</small></span>
            <strong className="shrink-0 text-expense">{money(amount(t))}</strong>
          </div>)}
        </div>
      </>}
    </div>
  </dialog>
}
