import { BudgetIcon } from './BudgetIcons'
import { useEffect, useState } from 'react'
import { loadReceipts, type Receipt } from './reconcile'
import { Button, Card } from '@beecount/ui'
import { amount, monthly, planFor } from './analysis'
import type { Context } from './BudgetAnalysis'

const field = 'min-w-0 rounded-md border bg-background p-2'
export function Offsets({ctx, picker}: {ctx: Context; picker: NonNullable<Context["picker"]>}) {
  const {result, current, records, money, budgets, save, viewer, busy, months} = ctx
  const [query,setQuery] = useState('')
  const [limit,setLimit] = useState(20)
  const [response,setResponse] = useState<{data?:Awaited<ReturnType<typeof loadReceipts>>}>()
  const {token,ledgerId,dateFrom,dateTo} = picker
  useEffect(()=>{
    let active=true
    setResponse(undefined)
    loadReceipts(ctx,{token,ledgerId,dateFrom,dateTo},()=>active)
      .then(data=>{if(active) setResponse({data})})
      .catch(()=>{if(active) setResponse({})})
    return ()=>{active=false}
  },[token,ledgerId,dateFrom,dateTo,records,result,ctx.incomplete])
  const data=response?.data
  const [source,setSource] = useState('')
  const [month,setMonth] = useState('')
  const [parts,setParts] = useState([{category:'', value:''}])
  const saved = records.filter(r=>r.kind==='allocation')
  const existing = new Map(saved.map(r=>[r.source,r]))
  const tx = data && [...data.pending,...data.done,...data.other].find(r=>r.tx.id===source)?.tx
  const targets = budgets.filter(b=>monthly(b) && b.type==='category' && b.category_id)
  const available = planFor(month || months[0], ctx.day, targets,
    ctx.history && {history:ctx.history, current, startMonths:ctx.startMonths})
  const values = parts.map(p=>({category:p.category,value:Math.round(Number(p.value)*100)}))
  const sum = values.reduce((n,p)=>n+p.value,0)
  const invalid = !tx || !month || month>current || sum>amount(tx) || !parts.length ||
    parts.some(p=>!available.some(b=>b.category_id===p.category) || !/^\d+(\.\d{1,2})?$/.test(p.value) || +p.value<=0) ||
    new Set(parts.map(p=>p.category)).size!==parts.length
  function edit(id: string) {
    const r = existing.get(id)
    setSource(id)
    setMonth(r?.month || months[0])
    setParts(r?.parts?.map(p=>({category:p.category,value:(p.value/100).toFixed(2)})) || [{category:'',value:''}])
  }
  async function remove(r:typeof saved[number]) {
    if(window.confirm('取消这笔报销匹配？原收入和支出不会改变。') && await save({kind:'allocation',source:r.source,revision:r.revision,remove:true})) setSource('')
  }
  function row({tx:t,record:r,paid,applied,remaining}:Receipt,manual=false) {
    const status = !r ? '未抵扣' : !r.valid ? '已暂停' : remaining===null ? '待核对'
      : !remaining ? '已完成' : applied ? '部分抵扣' : '未抵扣'
    const assigned = r?.parts?.reduce((n,p)=>n+p.value,0) ?? 0
    return <div key={t.id} className="px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2"><strong className="truncate"><BudgetIcon id={t.category_id}/>{t.note || t.category_name || '未分类收入'}</strong>
            {!manual && <span className="shrink-0 text-xs text-muted-foreground">{status}</span>}</p>
          <p className="truncate text-xs text-muted-foreground">{[new Date(t.happened_at).toLocaleDateString(),t.category_name,t.account_name].filter(Boolean).join(' · ')}</p>
        </div>
        <button className="shrink-0 rounded-md border px-2 py-1.5 text-xs disabled:opacity-50" disabled={busy||viewer||!targets.length}
          onClick={()=>source===t.id?setSource(''):edit(t.id)}>{source===t.id?'收起':r?'调整':'匹配'}</button>
      </div>
      <div className="mt-1 flex flex-wrap justify-between gap-x-2 text-xs tabular-nums">
        <span>到账 {money(paid)}</span>
        {!manual && <><span>已抵扣 {applied===null?'—':money(applied)}</span>
          <strong>剩余 {remaining===null?'—':money(remaining)}</strong></>}
      </div>
      {r && <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 break-words">{r.month} · {r.parts?.map((p,i)=><span key={p.category}>{i>0 && ' / '}<BudgetIcon id={p.category}/>{(targets.find(b=>b.category_id===p.category)?.category_name ||
          ctx.categories.find(c=>c.id===p.category)?.name || '原分类')+' '+money(p.value)}</span>)}</span>
        <button className="shrink-0 py-1" disabled={busy||viewer} onClick={()=>void remove(r)}>取消匹配</button>
      </div>}
      {r?.valid && applied!==null && assigned>applied && <p className="text-xs text-muted-foreground">已分配中有 {money(assigned-applied)} 尚无可抵扣支出</p>}
        {source===t.id && <div className="mt-2 space-y-2 rounded-lg bg-muted/40 p-2">
          {!available.length && <p>该月没有生效的分类月预算，请调整归属月。</p>}
          <label>预算归属月 <input type="month" className={field+" max-w-full"} max={current} value={month} onChange={e=>setMonth(e.target.value)}/></label>
          {parts.map((p,i)=><div key={i} className="flex gap-2">
            <BudgetIcon id={p.category}/><select aria-label="预算分类" className={field+' min-w-0 flex-1'} value={p.category} onChange={e=>setParts(parts.map((x,j)=>j===i?{...x,category:e.target.value}:x))}>
              <option value="">选择分类</option>{available.map(b=><option key={b.id} value={b.category_id!}>{b.category_name || b.category_id}</option>)}</select>
            <input className={field+' w-20 sm:w-28'} aria-label="报销金额" placeholder="金额" inputMode="decimal" value={p.value} onChange={e=>setParts(parts.map((x,j)=>j===i?{...x,value:e.target.value}:x))}/>
            <button disabled={parts.length===1} aria-label="移除分配" onClick={()=>setParts(parts.filter((_,j)=>i!==j))}>×</button>
          </div>)}
          <button className="underline" disabled={parts.length>=available.length} onClick={()=>setParts([...parts,{category:'',value:''}])}>＋ 拆分到其他分类</button>
          <p>已分配 {money(sum||0)} · 未分配 {money(amount(t)-(sum||0))}</p>
          {invalid && <p className="text-xs">分类不可重复，合计不能超过到账金额。</p>}
          <div className="flex gap-2"><Button disabled={busy||invalid||viewer} onClick={async()=>{
            if(await save({kind:'allocation',source,month,amount:amount(t),parts:values,revision:existing.get(source)?.revision})) setSource('')
          }}>确认匹配</Button><Button variant="outline" onClick={()=>setSource('')}>取消</Button></div>
        </div>}
      </div>
  }
  if (!response) return <p role="status">正在核对报销…</p>
  if (!data) return <p role="alert">收入读取失败，请刷新。</p>
  const matches = ({tx:t}:Receipt)=>[t.note,t.category_name,t.account_name].some(v=>v?.toLowerCase().includes(query.trim().toLowerCase())) || !query.trim()
  const pending=data.pending.filter(matches), done=data.done.filter(matches), other=data.other.filter(matches)
  const outside=saved.filter(r=>!data.ids.has(r.source) && (months.includes(r.month!) || !r.valid))
  const receipts=[...data.pending,...data.done]
  const paid=receipts.reduce((n,r)=>n+r.paid,0)
  const applied=receipts.reduce((n,r)=>n+(r.applied??0),0)
  const unknown=receipts.some(r=>r.remaining===null)
  const more=(count:number)=>count>limit && <button className="w-full p-2 text-xs" onClick={()=>setLimit(limit+20)}>再显示 20 笔</button>
  return <div className="space-y-2">
    {data.read<data.total && <p role="status">仅核对最新 {data.read} / {data.total} 笔收入，合计不完整。</p>}
    {!!data.ignored && <p>已跳过 {data.ignored} 笔缺少本位币金额或日期异常的收入。</p>}
    {!!data.uncertain.length && <p role="status">以下月份数据不完整，无法确认抵扣金额：{data.uncertain.join('、')}。</p>}
    {!targets.length && <p>请先在预算页启用分类月预算。</p>}
    <Card className="divide-y">
      <div className="grid grid-cols-3 gap-1 p-3 text-center text-xs tabular-nums">
        {['报销到账','已抵扣','剩余'].map((label,i)=><div key={label} className="min-w-0">
          <p className="text-muted-foreground">{label}</p>
          <strong className="break-all text-sm">{unknown && i>0?'—':money([paid,applied,paid-applied][i])}</strong>
        </div>)}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <h2 className="shrink-0 font-semibold">待核对 · {pending.length}</h2>
        <input className={field+' w-44 text-xs'} placeholder="搜索备注、分类或账户" value={query} maxLength={100}
          onChange={e=>{setSource('');setLimit(20);setQuery(e.target.value)}}/>
      </div>
      {pending.slice(0,limit).map(r=>row(r))}
      {more(pending.length)}
      {!pending.length && <p className="p-3 text-xs text-muted-foreground">{query?'未找到待核对记录':done.length?'已读取的报销均已抵扣':'本期未识别到报销，可从其他收入匹配'}</p>}
    </Card>
    {!!done.length && <details className="divide-y rounded-xl border bg-card">
      <summary className="cursor-pointer p-3">已完成 · {done.length} 笔</summary>
      {done.slice(0,limit).map(r=>row(r))}{more(done.length)}
    </details>}
    {!!other.length && <details className="divide-y rounded-xl border bg-card">
      <summary className="cursor-pointer p-3">其他收入 · {other.length} 笔</summary>
      {other.slice(0,limit).map(r=>row(r,true))}{more(other.length)}
    </details>}
    {!!outside.length && <details className="divide-y rounded-xl border bg-card">
      <summary className="cursor-pointer p-3">其他匹配记录 · {outside.length} 笔</summary>
      {outside.map(r=><div key={r.source} className="flex items-center justify-between gap-2 p-3 text-xs">
        <span>{r.label || '报销'} · {r.received?.slice(0,10)} 到账 · {r.valid && !ctx.incomplete?'抵扣 '+money(result.applied.get(r.source)??0):'待核对'}</span>
        <button className="shrink-0" disabled={busy||viewer} onClick={()=>void remove(r)}>取消匹配</button>
      </div>)}
    </details>}
  </div>
}
