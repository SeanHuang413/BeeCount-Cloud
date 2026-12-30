import { RecordIcon } from '../sean_shared/RecordIcon'
import { useState } from 'react'
import { visible, groups, monthly, totals, type Entry, type Group } from './analysis'
import { localReportDay } from '../sean_shared/reportData'

export type Money = (value:number)=>string
export type Detail = {title:string; entries:Entry[]; breakdown?:boolean}
export function Figures({entries,money}:{entries:Entry[];money:Money}) {
  const {income,expense,net}=totals(entries)
  return <div className="grid grid-cols-3 divide-x py-2 text-center tabular-nums">
    {['收入','支出','净收支'].map((label,i)=><div key={label} className="min-w-0 px-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <strong className={'block break-all text-sm md:text-lg '+['text-income','text-expense',''][i]}>
        {money([income,expense,net][i])}</strong>
    </div>)}
  </div>
}

export function GroupRows({rows,money,onPick}:{rows:Group[];money:Money;onPick:(g:Group)=>void}) {
  return <div className="divide-y">
    {rows.map(g=><button key={g.name} disabled={!g.count} onClick={()=>onPick(g)}
      className="grid w-full grid-cols-3 items-center gap-x-1 gap-y-1 px-3 py-2.5 text-left text-xs tabular-nums enabled:hover:bg-muted/60 disabled:opacity-60 md:grid-cols-[2fr_1fr_1fr_1fr] md:text-sm">
      <span className="col-span-3 flex min-w-0 items-center gap-2 md:col-span-1">
        <strong className="truncate text-sm"><RecordIcon kind="tag" />{g.name}</strong>
        <span className="shrink-0 text-xs text-muted-foreground">{g.count} 笔</span>
        {!!g.count && <span className="ml-auto md:hidden" aria-hidden="true">›</span>}
      </span>
      <span className="break-all text-income">收 {money(g.income)}</span>
      <span className="break-all text-expense">支 {money(g.expense)}</span>
      <span className="break-all text-right font-medium">净 {money(g.net)}</span>
    </button>)}
  </div>
}

export function Entries({entries,money,sources}:{entries:Entry[];money:Money;sources:boolean}) {
  const [limit,more]=useState(30)
  return <div className="divide-y">
    {entries.slice(0,limit).map(({tx,cents,tags})=><div key={tx.id} className="flex items-center gap-2 px-3 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <div className="break-words"><RecordIcon kind={tx.tx_type} />{tx.note || tx.category_name || '未分类'}</div>
        <p className="text-xs text-muted-foreground">{[localReportDay(tx.happened_at),tx.note && tx.category_name,tx.account_name].filter(Boolean).join(' · ')}</p>
        <p className="break-words text-xs text-muted-foreground">{tags.filter(t=>visible(t,sources)).map(t=>'#'+t).join(' ')}</p>
      </div>
      <strong className={'max-w-[44%] break-all tabular-nums '+(tx.tx_type==='income'?'text-income':'text-expense')}>
        {tx.tx_type==='income'?'+':'−'}{money(cents)}</strong>
    </div>)}
    {limit < entries.length && <button className="w-full py-3 text-xs" onClick={()=>more(limit+30)}>查看更多（剩余 {entries.length-limit} 笔）</button>}
  </div>
}

export function TagDetails({detail,months,money,sources,close}:{
  detail:Detail;months:string[];money:Money;sources:boolean;close:()=>void
}) {
  const [part,setPart]=useState<Group>()
  const entries=part?.entries ?? detail.entries
  const categories=groups(entries.filter(e=>e.tx.tx_type==='expense'),e=>[e.tx.category_name || '未分类'])
  return <dialog aria-label="标签明细" ref={d=>{if(d && !d.open)d.showModal()}} onCancel={close}
    className="w-[min(96vw,680px)] max-w-none rounded-xl bg-card p-0 text-sm text-foreground backdrop:bg-black/40">
    <div className="flex max-h-[86dvh] flex-col">
      <header className="flex items-center gap-2 px-3 pt-2">
        {part && <button className="shrink-0 py-2" onClick={()=>setPart(undefined)}>‹ 返回</button>}
        <strong className="min-w-0 flex-1 truncate">{detail.title} {part?.name}</strong>
        <button className="shrink-0 p-2" onClick={close}>关闭</button>
      </header>
      <Figures entries={entries} money={money}/>
      <div className="divide-y overflow-y-auto overscroll-contain" key={part?.name ?? ''}>
        {detail.breakdown && !part && <>
          <details><summary className="cursor-pointer p-3">每月收支</summary>
            <GroupRows rows={monthly(entries,months).reverse()} money={money} onPick={setPart}/></details>
          {!!categories.length && <details><summary className="cursor-pointer p-3">支出分类 · {categories.length}</summary>
            {categories.map(g=><button key={g.name} className="flex w-full justify-between gap-2 px-3 py-2" onClick={()=>setPart(g)}>
              <span><RecordIcon kind="tag" />{g.name} · {g.count} 笔</span><span className="text-expense">{money(g.expense)} ›</span>
            </button>)}</details>}
        </>}
        <p className="px-3 pt-2 text-xs text-muted-foreground">交易明细 · {entries.length} 笔</p>
        <Entries {...{entries,money,sources}}/>
      </div>
    </div>
  </dialog>
}
