import { useMemo, useState } from 'react'
import type { BudgetEdit, BudgetRecord, ReadBudget, WorkspaceCategory, WorkspaceTransaction } from '@beecount/api-client'
import { Button, Card } from '@beecount/ui'
import { analyze, amount, monthly, monthsFor, type Line } from './analysis'
import { BalanceChart } from './BalanceChart'
import { Offsets } from './Offsets'

type Props = {
  months: string[]; day: number; current: string; currency: string; mode: string
  transactions: WorkspaceTransaction[]; categories: WorkspaceCategory[]; budgets: ReadBudget[]
  picker?: {token: string; ledgerId: string; dateFrom: string; dateTo: string}
  onOffsets?: () => void
  records: BudgetRecord[]; save: (edit: BudgetEdit) => Promise<boolean>; busy: boolean; viewer: boolean
}
export type Context = Props & { result: ReturnType<typeof analyze>; money: (n: number) => string }
const muted = 'text-xs text-muted-foreground'
const percent = (n: number, limit: number) => limit ? (n / limit * 100).toFixed(1) + '%' : '—'
const tone = (v: number, cap: number) => !v ? 'bg-muted' : v > cap ? 'bg-red-500/15 text-red-600 dark:text-red-400'
  : v >= cap * .8 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'

export function BudgetAnalysis(props: Props) {
  const {months, day, transactions, categories, budgets, records, current, currency, viewer, mode} = props
  const [after, setAfter] = useState(true)
  const [sort, setSort] = useState('超支优先')
  const [filter, setFilter] = useState('全部')
  const [detail, setDetail] = useState<Line>()
  const [query, setQuery] = useState('')
  const [largest, setLargest] = useState(false)
  const result = useMemo(() => analyze(months, day, budgets, categories, transactions, records),
    [months.join(), day, budgets, categories, transactions, records])
  const {summary: s, periods, lines} = result
  const end = months[months.length-1]
  const year = useMemo(() => analyze(monthsFor('年',end,end),day,budgets,categories,transactions,records),
    [end,day,budgets,categories,transactions,records])
  const hasOffsets = s.offset > 0 || year.summary.offset > 0
  const net = !hasOffsets || after
  const monthLabel = end === current ? '本月' : Number(end.slice(5)) + '月'
  const yearRows = new Map(year.lines.map(l=>[l.id,l]))
  const lastRows = new Map(periods[periods.length-1].lines.map(l=>[l.id,l]))
  const fmt = new Intl.NumberFormat('zh-CN', {style:'currency', currency})
  const money = (v: number) => fmt.format(v / 100)
  const used = (r: Line) => r.spent - (net ? r.offset : 0)
  const remaining = (r: Line) => r.limit - used(r)
  const status = (r: Line) => !used(r) ? '零支出' : remaining(r) < 0 ? '超支' : used(r) >= r.limit * .8 ? '接近用完' : '正常'
  const show = (r: Line) => {setQuery(''); setDetail(r)}
  const periodName = mode==='月'?'月':mode==='年'?'年内':'近12个月'
  const yearLabel = end.slice(0,4)+'年初至'+Number(end.slice(5))+'月'
  function balanceCell(line: Line | undefined, label: string) {
    if (!line) return '—'
    const value = remaining(line)
    const color = value<0?'text-red-600 dark:text-red-400':value>0?'text-emerald-700 dark:text-emerald-400':''
    return <button className="max-w-full text-left hover:underline lg:text-right"
      onClick={()=>show({...line,name:line.name+' · '+label})}>
      <strong className={color}>{value>0?'+':''}{money(value)}</strong>
      <span className="block text-xs text-muted-foreground">结余率 {percent(value,line.limit)}</span>
    </button>
  }
  const selected = lines.filter(r => filter === '全部' || status(r) === filter)
    .sort((a,b) => sort === '超支优先' ? remaining(a)-remaining(b) : sort === '使用率' ?
      used(b)/(b.limit || 1)-used(a)/(a.limit || 1) : sort === '剩余最多' ? remaining(b)-remaining(a) : used(b)-used(a))
  const outside = periods.reduce((n,p) => n+p.outside,0)
  const gross = periods.reduce((n,p) => n+p.gross,0)
  const complete = periods.filter(p => p.month !== current && p.summary.limit)
  const now = new Date()
  const start = new Date(+current.slice(0,4), +current.slice(5)-1, day)
  const days = new Date(start.getFullYear(), start.getMonth()+1, 0).getDate()
  const elapsed = now.getDate() - day + 1 + (now.getDate() < day ? days : 0)
  const excess = lines.filter(r => remaining(r)<0)
  const detailTx = detail?.txs.filter(t => !query || t.note?.includes(query)).sort((a,b) =>
    largest ? amount(b)-amount(a) : Date.parse(b.happened_at)-Date.parse(a.happened_at)) ?? []
  const annual = periods.reduce((v,p) => v+p.summary.limit,0) + (12-periods.length)*periods[periods.length-1].summary.limit
  return <div className="space-y-4 text-sm tabular-nums">
    {viewer && props.picker && <p>查看者无法修改对冲。</p>}
    {records.some(r => !r.valid) && <p className="text-amber-700 dark:text-amber-300">部分对冲已暂停，请重新核对。</p>}
    {budgets.some(b => b.enabled && !monthly(b)) && <p>只显示月预算。</p>}
    {props.picker ? <Offsets ctx={{...props,result,money}} picker={props.picker}/> : <>
      {!s.limit && <p>请在官方预算页启用月预算。</p>}
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="font-medium">{remaining(s)<0?'已超支':'预算结余'}</h2>
            <strong className={'break-words text-2xl '+(remaining(s)<0?'text-red-600 dark:text-red-400':'')}>{money(Math.abs(remaining(s)))}</strong>
            {months.includes(current) && <span className={muted}>本期未结束</span>}
          </div>
          {hasOffsets && <div className="flex rounded-lg bg-muted p-1">{['报销前','报销后'].map((v,i) =>
            <button key={v} aria-pressed={net===!!i} className="rounded-md px-3 py-1.5 aria-pressed:bg-background aria-pressed:shadow-sm" onClick={()=>setAfter(!!i)}>{v}</button>)}</div>}
        </div>
        <div className="relative h-2 rounded-full bg-muted">
          <div className={'h-full rounded-full '+(remaining(s)<0?'bg-red-500':'bg-emerald-500')} style={{width:Math.min(100,used(s)/(s.limit||1)*100)+'%'}}/>
          {mode==='月' && end===current && <span className="absolute -top-1 h-4 w-0.5 bg-foreground" style={{left:percent(elapsed,days)}}/>}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
          <span>{periods.every(p=>p.total)?'总预算':'分类预算合计'} {money(s.limit)}</span>
          <span>已用 {money(used(s))} · {percent(used(s),s.limit)}</span>
          {s.offset>0 && <button className="underline underline-offset-4" onClick={props.onOffsets}>报销 {money(s.offset)}</button>}
          {mode==='月' && end===current && <span>时间进度 {percent(elapsed,days)}</span>}
          {mode==='年' && months.length<12 && <span>全年计划 {money(annual)}</span>}
        </div>
      </Card>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-base font-semibold">分类结余</h2>
          <select aria-label="分类状态" className="rounded-md border bg-background px-2 py-1.5" value={filter} onChange={e=>setFilter(e.target.value)}>
            {['全部','超支','接近用完','正常','零支出'].map(v=><option key={v} value={v}>{v==='超支'?'超支 ('+excess.length+')':v}</option>)}
          </select>
          <select aria-label="排序" className="rounded-md border bg-background px-2 py-1.5" value={sort} onChange={e=>setSort(e.target.value)}>
            {['超支优先','使用率','剩余最多','支出最高'].map(v=><option key={v}>{v}</option>)}
          </select>
        </div>
        {!selected.length && <p className="py-5 text-center text-muted-foreground">暂无符合条件的分类预算</p>}
        {!!selected.length && <Card className="overflow-hidden">
          <div className="hidden max-h-[65vh] overflow-auto lg:block">
            <table className="w-full text-right text-sm">
              <thead className="sticky top-0 z-10 bg-muted text-xs text-muted-foreground">
                <tr className="[&>th]:whitespace-nowrap [&>th]:px-3 [&>th]:py-3 [&>th]:font-medium">
                  <th scope="col" className="text-left">分类</th>
                  <th scope="col">{periodName}预算</th>
                  <th scope="col">支出</th>
                  {s.offset>0 && <th scope="col">报销</th>}
                  {s.offset>0 && net && <th scope="col">实际承担</th>}
                  <th scope="col">使用率</th>
                  <th scope="col">{monthLabel}结余</th>
                  <th scope="col">年度累计结余</th>
                  {mode==='近12个月' && <th scope="col">近12个月结余</th>}
                  <th scope="col">明细</th>
                </tr>
              </thead>
              <tbody className="divide-y">{selected.map(r=>
                <tr key={r.id} className="hover:bg-muted/40 [&>td]:whitespace-nowrap [&>td]:px-3 [&>td]:py-2">
                  <th scope="row" className="max-w-48 break-words px-3 py-2 text-left font-medium">
                    <button onClick={()=>show(r)} className="text-left hover:underline">{r.name}{r.nested && ' · 子项'}</button>
                  </th>
                  <td>{money(r.limit)}</td>
                  <td>{money(r.spent)}</td>
                  {s.offset>0 && <td>{r.offset?money(r.offset):'—'}</td>}
                  {s.offset>0 && net && <td>{money(used(r))}</td>}
                  <td><span className={'rounded-md px-2 py-1 text-xs '+tone(used(r),r.limit)}>{percent(used(r),r.limit)}</span></td>
                  <td>{balanceCell(lastRows.get(r.id),end)}</td>
                  <td>{balanceCell(yearRows.get(r.id),yearLabel)}</td>
                  {mode==='近12个月' && <td>{balanceCell(r,'近12个月')}</td>}
                  <td><button className="hover:underline" onClick={()=>show(r)}>{r.txs.length} 笔 ›</button></td>
                </tr>)}</tbody>
            </table>
          </div>
          <div className="divide-y lg:hidden">
            {selected.map(r=><div key={r.id} className="px-3 py-3">
              <button className="flex w-full items-center justify-between gap-2 text-left" onClick={()=>show(r)}>
                <strong className="min-w-0 break-words">{r.name}{r.nested && ' · 子项'}</strong>
                <span className={'shrink-0 rounded-md px-2 py-1 text-xs '+tone(used(r),r.limit)}>{percent(used(r),r.limit)} · {r.txs.length} 笔 ›</span>
              </button>
              <div className="my-1.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                <span>{periodName}预算 {money(r.limit)}</span><span>已用 {money(used(r))}</span>
                {r.offset>0 && <span>报销 {money(r.offset)}</span>}
                {mode==='近12个月' && <span>期间结余 {money(remaining(r))}</span>}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="min-w-0 break-words"><p className={muted}>{monthLabel}结余</p>{balanceCell(lastRows.get(r.id),end)}</div>
                <div className="min-w-0 break-words"><p className={muted}>年度累计结余</p>{balanceCell(yearRows.get(r.id),yearLabel)}</div>
              </div>
            </div>)}
          </div>
        </Card>}
      </section>
      <BalanceChart result={mode==='月'?year:result} used={used} money={money}/>
      <div className="space-y-3">
        <button className="text-left text-xs text-muted-foreground hover:underline" onClick={()=>show({...s,name:'未覆盖支出',txs:periods.flatMap(p=>p.uncovered)})}>分类覆盖率 {percent(gross-outside,gross)} · 未覆盖支出 {money(outside)} →</button>
        {mode==='年' && <details className="space-y-3 rounded-xl border bg-card p-4"><summary className="cursor-pointer font-medium">分类月度使用率</summary>
          {lines.map(r=>({r,count:complete.filter(p=>p.lines.some(l=>l.id===r.id && remaining(l)<0)).length})).sort((a,b)=>b.count-a.count).map(({r,count})=>
            <div key={r.id}><div className="mb-1 flex justify-between"><span>{r.name}</span><span className={muted}>已结束月份超支 {count} 次</span></div>
              <div className="grid grid-cols-3 gap-1 sm:grid-cols-6 xl:grid-cols-12">{periods.map(p=>{
                const l=p.lines.find(item=>item.id===r.id)
                return <button key={p.month} disabled={!l} onClick={()=>l && show({...l,name:p.month+' · '+l.name})} className={'rounded py-2 text-xs '+(l?tone(used(l),l.limit):'bg-muted')}>{p.month.slice(5)}月<br/>{l?percent(used(l),l.limit):'—'}</button>
              })}</div></div>)}</details>}
      </div>
    </>}
    {detail && <dialog ref={d=>{if(d && !d.open)d.showModal()}} onCancel={()=>setDetail(undefined)} className="w-[min(94vw,640px)] rounded-xl bg-card p-5 text-foreground backdrop:bg-black/40">
      <div className="mb-3 flex items-center justify-between"><strong>{detail.name} · 原始支出</strong><Button variant="outline" onClick={()=>setDetail(undefined)}>关闭</Button></div>
      <div className="flex gap-2"><input autoFocus placeholder="搜索备注" className="min-w-0 flex-1 rounded border bg-background p-2" value={query} onChange={e=>setQuery(e.target.value)}/>
        <button onClick={()=>setLargest(!largest)}>{largest?'金额优先':'最新优先'} ⇅</button></div>
      <p className="py-3">{detailTx.length} 笔 · {money(detailTx.reduce((n,t)=>n+amount(t),0))}</p>
      <div className="max-h-[55vh] divide-y overflow-y-auto">{detailTx.map(t=><div key={t.id} className="flex justify-between gap-2 py-3"><span>{t.note || t.category_name || '未分类'}<small className="block">{new Date(t.happened_at).toLocaleDateString()} · {t.account_name}</small></span><strong>{money(amount(t))}</strong></div>)}</div>
    </dialog>}
  </div>
}
