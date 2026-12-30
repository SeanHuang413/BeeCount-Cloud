import { RecordIcon } from '../sean_shared/RecordIcon'
import type { WorkspaceTransaction } from '@beecount/api-client'
import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { groups, initial, match, monthly, tagEntries, visible, type Criteria, type Entry, type Group } from './analysis'
import { Entries, Figures, GroupRows, TagDetails, type Detail, type Money } from './TagDetails'

const field='min-w-0 rounded-md border bg-background px-2 py-2 text-xs'
const toggle='rounded-md px-2 py-2 text-xs aria-pressed:bg-primary/10 aria-pressed:font-semibold aria-pressed:text-primary'
const palette=['#0284c7','#db2777','#0d9488','#9333ea','#ea580c']
function Trend({rows,entries,months,money,pick}:{rows:Group[];entries:Entry[];months:string[];money:Money;pick:(d:Detail)=>void}) {
  const [metric,setMetric]=useState<'expense'|'income'|'net'>('expense')
  const shown=rows.slice(0,5)
  const series=shown.map(g=>monthly(g.entries,months))
  const periods=monthly(entries,months)
  const data=periods.map((p,i)=>({month:p.name.slice(2).replace('-','/'),
    ...Object.fromEntries(series.map((s,j)=>['v'+j,s[i][metric]/100]))}))
  return <>
    <div className="rounded-xl border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="text-xs text-muted-foreground">对比 {shown.length} / {rows.length} 个标签</span>
        <div>{(['expense','income','net'] as const).map((v,i)=><button key={v} className={toggle}
          aria-pressed={metric===v} onClick={()=>setMetric(v)}>{['支出','收入','净收支'][i]}</button>)}</div>
      </div>
      {rows.length>5 && <p className="text-xs text-muted-foreground">默认按支出展示前 5 个，筛选标签可更换曲线。</p>}
      <div className="my-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {shown.map((g,i)=><button key={g.name} className="max-w-full truncate" onClick={()=>pick({title:g.name,entries:g.entries,breakdown:true})}>
          <span style={{color:palette[i]}}>●</span> {g.name} ›</button>)}
      </div>
      <div className="h-44 min-w-0 md:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{top:10,right:16,left:0,bottom:0}}>
            <CartesianGrid vertical={false} strokeDasharray="3 4" strokeOpacity={.35}/>
            <XAxis dataKey="month" tick={{fontSize:10}} minTickGap={15} tickLine={false}/>
            <YAxis width={56} tick={{fontSize:10}} axisLine={false} tickLine={false}/>
            <Tooltip formatter={v=>money(Math.round(Number(v)*100))}
              contentStyle={{background:'hsl(var(--card))',borderRadius:8,fontSize:12}}/>
            {shown.map((g,i)=><Line key={g.name} name={g.name} dataKey={'v'+i} stroke={palette[i]}
              strokeWidth={2} dot={{r:2}} isAnimationActive={false}/>)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
    <div className="rounded-xl border bg-card">
      <h3 className="px-3 pt-3 text-xs text-muted-foreground">全部匹配标签 · 每月去重合计</h3>
      <GroupRows rows={periods.reverse()} money={money} onPick={g=>pick({title:g.name,entries:g.entries})}/>
    </div>
  </>
}

function Filters({entries,f,change}:{entries:Entry[];f:Criteria;change:(v:Criteria)=>void}) {
  const [exclude,setExclude]=useState(false)
  const tags=Array.from(new Set(entries.flatMap(e=>e.tags))).filter(t=>visible(t,f.sources)).sort((a,b)=>a.localeCompare(b,'zh'))
  function select(t:string) {
    const include=f.include.filter(v=>v!==t), omit=f.exclude.filter(v=>v!==t)
    if (exclude && !f.exclude.includes(t)) omit.push(t)
    if (!exclude && !f.include.includes(t)) include.push(t)
    change({...f,include,exclude:omit})
  }
  return <div className="space-y-2 p-3">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <div>
        <button className={toggle} aria-pressed={!exclude} onClick={()=>setExclude(false)}>包含</button>
        <button className={toggle} aria-pressed={exclude} onClick={()=>setExclude(true)}>排除</button>
      </div>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={f.sources}
        onChange={e=>change({...f,sources:e.target.checked,include:f.include.filter(t=>visible(t,e.target.checked)),
          exclude:f.exclude.filter(t=>visible(t,e.target.checked))})}/>显示记账来源</label>
    </div>
    <div className="flex max-h-36 flex-wrap gap-1 overflow-y-auto overscroll-contain">
      {tags.map(t=><button key={t} className={toggle+' max-w-full break-all border'} aria-pressed={f.include.includes(t)||f.exclude.includes(t)}
        onClick={()=>select(t)}>{f.exclude.includes(t)?'排除 · ':f.include.includes(t)?'✓ ':''}<RecordIcon kind="tag" />{t}</button>)}
      {!tags.length && <span className="text-xs text-muted-foreground">当前范围没有可见标签</span>}
    </div>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      <select aria-label="匹配方式" className={field} value={f.all?'all':'any'} onChange={e=>change({...f,all:e.target.value==='all'})}>
        <option value="any">任一选中标签</option><option value="all">同时包含全部</option>
      </select>
      {(['category','account'] as const).map(k=>{
        const label=k==='category'?'分类':'账户'
        const options=new Map(entries.map(e=>[e[k],(k==='category'?e.tx.category_name:e.tx.account_name)||'未指定']))
        return <select key={k} className={field} aria-label={label} value={f[k]} onChange={e=>change({...f,[k]:e.target.value})}>
          <option value="">全部{label}</option>
          {Array.from(options,([id,name])=><option key={id} value={id}>{name}</option>)}
        </select>
      })}
      <select className={field} aria-label="收支类型" value={f.type} onChange={e=>change({...f,type:e.target.value})}>
        <option value="">全部收支</option><option value="expense">仅支出</option><option value="income">仅收入</option>
      </select>
    </div>
    <input className={field+' w-full'} placeholder="搜索交易备注" value={f.query} onChange={e=>change({...f,query:e.target.value})}/>
  </div>
}

type Props = {
  tab:number; setTab:(index:number)=>void
  transactions:WorkspaceTransaction[]; months:string[]; currency:string; names:Map<string,string>; now:Date
}
export function TagPanel({transactions,months,currency,names,now,tab,setTab}:Props) {
  const [f,change]=useState(initial)
  const [open,setOpen]=useState(tab===2)
  const [detail,pick]=useState<Detail>()
  const {entries,unresolved}=useMemo(()=>tagEntries(transactions,months,currency,names,now),
    [transactions,months.join(),currency,names,now])
  const matches=useMemo(()=>match(entries,f),[entries,f])
  const rows=useMemo(()=>groups(matches,e=>e.tags.filter(t=>visible(t,f.sources)&&(!f.include.length||f.include.includes(t)))),[matches,f])
  const fmt=new Intl.NumberFormat('zh-CN',{style:'currency',currency,minimumFractionDigits:0,maximumFractionDigits:2})
  const money=(v:number)=>fmt.format(v/100)
  const filtered=f.include.length+f.exclude.length+[f.category,f.account,f.query,f.type,f.sources].filter(Boolean).length
  return <div className="min-w-0 space-y-2 text-sm">
    <div className="flex items-center justify-between gap-1">
      <div className="flex rounded-lg bg-muted p-0.5">
        {['专项结算','月度趋势','组合查询'].map((t,i)=><button key={t} aria-pressed={tab===i}
          className="rounded-md px-1.5 py-2 text-xs aria-pressed:bg-background aria-pressed:font-medium aria-pressed:shadow-sm md:px-4 md:text-sm"
          onClick={()=>{setTab(i);setOpen(i===2)}}>{t}</button>)}
      </div>
      <button className="shrink-0 rounded-md border px-2 py-2 text-xs" aria-expanded={open} onClick={()=>setOpen(!open)}>
        {open?'收起':'筛选'}{filtered?' · '+filtered:''}</button>
    </div>
    {!!unresolved && <p>有 {unresolved} 笔交易缺少标签名称，部分标签未计入。</p>}
    <div className="divide-y rounded-xl border bg-card">
      {open && <Filters {...{entries,f,change}}/>}
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-muted-foreground">
        <button onClick={()=>pick({title:'去重合计',entries:matches})} disabled={!matches.length}>去重合计 · {matches.length} 笔 ›</button>
        {filtered>0 && <button onClick={()=>change(initial)}>清空筛选</button>}
      </div>
      <Figures entries={matches} money={money}/>
    </div>
    {!rows.length ? <p className="py-6 text-center text-muted-foreground">没有匹配的带标签收支</p>
      : tab===0 ? <div className="rounded-xl border bg-card">
        <p className="px-3 pt-2 text-xs text-muted-foreground">共 {rows.length} 个标签 · 同一笔可归入多个标签，合计只算一次</p>
        <GroupRows rows={rows} money={money} onPick={g=>pick({title:g.name,entries:g.entries,breakdown:true})}/>
      </div> : tab===1 ? <Trend {...{rows,entries:matches,months,money,pick}}/>
      : <div className="rounded-xl border bg-card"><Entries entries={matches} money={money} sources={f.sources}/></div>}
    {detail && <TagDetails {...{detail,months,money,sources:f.sources}} close={()=>pick(undefined)}/>}
  </div>
}
