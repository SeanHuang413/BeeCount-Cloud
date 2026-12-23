import { useEffect, useState } from 'react'
import { fetchWorkspaceTransactions, type WorkspaceTransactionPage } from '@beecount/api-client'
import { prepareReportTransactions } from '../sean_shared/reportData'
import { Button, Card } from '@beecount/ui'
import { amount, monthly } from './analysis'
import type { Context } from './BudgetAnalysis'

const field = 'min-w-0 rounded-md border bg-background p-2'
export function Offsets({ctx, picker}: {ctx: Context; picker: NonNullable<Context["picker"]>}) {
  const {result, current, records, money, budgets, save, viewer, busy, months} = ctx
  const [query,setQuery] = useState('')
  const [page,setPage] = useState(0)
  const [response,setResponse] = useState<{key:string; data?:WorkspaceTransactionPage}>()
  const {token,ledgerId,dateFrom,dateTo} = picker
  const key = JSON.stringify([ledgerId,dateFrom,dateTo,page,query])
  const size = 20
  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      fetchWorkspaceTransactions(token, {ledgerId,dateFrom,dateTo,txType:'income',q:query.trim(),limit:size,offset:page*size})
        .then(data=>{if(active) setResponse({key,data})})
        .catch(()=>{if(active) setResponse({key})})
    }, query ? 300 : 0)
    return () => { active=false; clearTimeout(timer) }
  }, [token,key,ledgerId,dateFrom,dateTo,page,query])
  const loading = response?.key !== key
  const data = loading ? undefined : response?.data
  const prepared = prepareReportTransactions(data?.items ?? [], ctx.currency)
  const list = prepared.transactions
  const [source,setSource] = useState('')
  const [month,setMonth] = useState('')
  const [parts,setParts] = useState([{category:'', value:''}])
  const saved = records.filter(r=>r.kind==='allocation')
  const existing = new Map(saved.map(r=>[r.source,r]))
  const tx = list.find(t=>t.id===source)
  const targets = budgets.filter(b=>monthly(b) && b.type==='category' && b.category_id)
  const values = parts.map(p=>({category:p.category,value:Math.round(Number(p.value)*100)}))
  const sum = values.reduce((n,p)=>n+p.value,0)
  const invalid = !tx || !month || month>current || sum>amount(tx) || !parts.length ||
    parts.some(p=>!targets.some(b=>b.category_id===p.category) || !/^\d+(\.\d{1,2})?$/.test(p.value) || +p.value<=0) ||
    new Set(parts.map(p=>p.category)).size!==parts.length
  function edit(id: string) {
    const r = existing.get(id)
    setSource(id)
    setMonth(r?.month || months[0])
    setParts(r?.parts?.map(p=>({category:p.category,value:(p.value/100).toFixed(2)})) || [{category:'',value:''}])
  }
  return <div className="space-y-4">
    <p className="text-muted-foreground">选择到账收入，手动分配到预算。支持跨月。</p>
    <Card className="divide-y">
      <h2 className="p-4 font-semibold">本期已对冲 · {money(result.summary.offset)}</h2>
      {saved.filter(r=>months.includes(r.month!) || !r.valid).map(r=>{
        const applied = result.applied.get(r.source) || 0
        return <div key={r.source} className="flex flex-wrap items-center justify-between gap-2 p-4">
          <div><strong>{r.month} · {r.valid?'已抵扣 '+money(applied):'已暂停，请重新匹配'}</strong>
            <p>{r.parts?.map(p=>(targets.find(b=>b.category_id===p.category)?.category_name || p.category)+' '+money(p.value)).join(' / ')}</p>
            <p className="text-xs text-muted-foreground">{new Date(r.received!).toLocaleDateString()} 到账 {money(r.amount!)} · 未抵扣 {money(r.amount!-applied)}</p></div>
          <Button variant="outline" disabled={busy||viewer} onClick={async()=>{
            if(window.confirm('取消这笔手动对冲？原收入和支出不会改变。') && await save({kind:'allocation',source:r.source,revision:r.revision,remove:true})) setSource('')
          }}>取消对冲</Button>
        </div>
      })}
    </Card>
    <Card className="divide-y">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4"><h2 className="font-semibold">本期收入 {data && `· ${data.total} 笔`}</h2>
        <input className={field} placeholder="搜索备注、分类或账户" value={query} maxLength={100} onChange={e=>{setSource('');setPage(0);setQuery(e.target.value)}}/></div>
      {loading ? <p className="p-4">查询中…</p> : !data ? <p role="alert" className="p-4">查询失败，请刷新。</p> :
        !data.total && <p className="p-4">本期没有匹配的收入。</p>}
      {!!prepared.ignoredCount && <p className="p-4">本页 {prepared.ignoredCount} 笔外币收入缺少折算金额，已跳过。</p>}
      {!targets.length && <p className="p-4">请先在官方预算页启用分类月预算。</p>}
      {list.map(t=><div key={t.id} className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 break-words">{t.note || t.category_name || '未分类收入'}
            <p className="text-xs text-muted-foreground">{new Date(t.happened_at).toLocaleDateString()} · {t.category_name} · {t.account_name}</p></div>
          <strong>{money(amount(t))}</strong>
          <Button variant="outline" disabled={busy||viewer||!targets.length} onClick={()=>edit(t.id)}>
            {existing.has(t.id)?'调整 · '+existing.get(t.id)?.month:'手动匹配'}</Button>
        </div>
        {source===t.id && <div className="mt-3 space-y-3 rounded-lg bg-muted/40 p-3">
          <label>预算归属月 <input type="month" className={field} max={current} value={month} onChange={e=>setMonth(e.target.value)}/></label>
          {parts.map((p,i)=><div key={i} className="flex gap-2">
            <select aria-label="预算分类" className={field+' flex-1'} value={p.category} onChange={e=>setParts(parts.map((x,j)=>j===i?{...x,category:e.target.value}:x))}>
              <option value="">选择分类</option>{targets.map(b=><option key={b.id} value={b.category_id!}>{b.category_name || b.category_id}</option>)}</select>
            <input className={field+' w-28'} aria-label="对冲金额" placeholder="金额" inputMode="decimal" value={p.value} onChange={e=>setParts(parts.map((x,j)=>j===i?{...x,value:e.target.value}:x))}/>
            <button disabled={parts.length===1} aria-label="移除分配" onClick={()=>setParts(parts.filter((_,j)=>i!==j))}>×</button>
          </div>)}
          <button className="underline" disabled={parts.length>=targets.length} onClick={()=>setParts([...parts,{category:'',value:''}])}>＋ 拆分到其他分类</button>
          <p>已分配 {money(sum||0)} · 未分配 {money(amount(t)-(sum||0))}</p>
          {invalid && <p className="text-xs">分类不可重复，合计不能超过到账金额。</p>}
          <div className="flex gap-2"><Button disabled={busy||invalid||viewer} onClick={async()=>{
            if(await save({kind:'allocation',source,month,amount:amount(t),parts:values,revision:existing.get(source)?.revision})) setSource('')
          }}>确认对冲</Button><Button variant="outline" onClick={()=>setSource('')}>取消</Button></div>
        </div>}
      </div>)}
      {data && data.total>size && <div className="flex items-center justify-center gap-3 p-3">
        <Button variant="outline" disabled={busy || !page} onClick={()=>{setSource('');setPage(page-1)}}>上一页</Button>
        {page+1} / {Math.ceil(data.total/size)}
        <Button variant="outline" disabled={busy || (page+1)*size>=data.total} onClick={()=>{setSource('');setPage(page+1)}}>下一页</Button>
      </div>}
    </Card>
  </div>
}
