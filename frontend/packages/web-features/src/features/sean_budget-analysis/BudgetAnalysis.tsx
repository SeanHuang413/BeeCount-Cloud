import { useSeanRefresh } from '../../lib/useSeanRefresh'
import { BudgetIcon } from './BudgetIcons'
import { DashboardHelp } from '../sean_dashboard/Help'
import { useMemo, useState } from 'react'
import type { BudgetHistory, BudgetEdit, BudgetRecord, ReadBudget, WorkspaceCategory, WorkspaceTransaction } from '@beecount/api-client'
import { Card } from '@beecount/ui'
import { BudgetTrace, traceRows, type Trace } from './BudgetTrace'
import { analyze, monthly, monthsFor, shift, type Line } from './analysis'
import { BalanceChart } from './BalanceChart'
import { periodMetrics } from './outlook'
import { Offsets } from './Offsets'
import { UncoveredExpenses } from './UncoveredExpenses'

type Props = {
  incomplete?: boolean
  startMonths?: ReadonlyMap<string,string>
  previousTransactions?: WorkspaceTransaction[]
  yearStatus?: string
  history?: BudgetHistory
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
  const [expanded, setExpanded] = useState(false)
  const [sort, setSort] = useState('超支优先')
  const [filter, setFilter] = useState('全部')
  const [detail, setDetail] = useState<Trace>()
  useSeanRefresh(() => setDetail(undefined))
  const timeline = useMemo(() => props.history && {history: props.history, current, startMonths:props.startMonths}, [props.history, current, props.startMonths])
  const result = useMemo(() => analyze(months, day, budgets, categories, transactions, records, timeline),
    [months.join(), day, budgets, categories, transactions, records, timeline])
  const {summary: s, periods, lines} = result
  const end = months[months.length-1]
  const year = useMemo(() => {
    if (props.yearStatus || mode==='年' || props.picker) return result
    const rows = props.previousTransactions ? transactions.concat(props.previousTransactions) : transactions
    return analyze(monthsFor('年',end,end),day,budgets,categories,rows,records,timeline)
  },[end,day,budgets,categories,transactions,records,timeline,result,mode,props.yearStatus,props.previousTransactions,props.picker])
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
  const show = (r:Line) => setDetail({title:r.name,rows:[{month:'',line:r}],direct:true})
  const trace = (line:Line, scope=periods, note?:string) => setDetail({
    title:line.id ? line.name : '预算明细', rows:traceRows(scope,line.id),note,
  })
  const figure = (line:Line,value:number,label='') => <button className="hover:underline"
    onClick={()=>trace(line)}>{label}{money(value)}</button>
  const periodName = mode==='月'?'月':mode==='年'?'年内':'近12个月'
  const yearLabel = end.slice(0,4)+'年初至'+Number(end.slice(5))+'月'
  function balanceCell(line: Line | undefined, label: string) {
    if (label===yearLabel && props.yearStatus) return '—'
    if (!line) return '—'
    const value = remaining(line)
    const color = value<0?'text-red-600 dark:text-red-400':value>0?'text-emerald-700 dark:text-emerald-400':''
    return <button className="max-w-full text-left hover:underline lg:text-right"
      onClick={()=>trace(line,label===yearLabel ? year.periods : label===end ? periods.slice(-1) : periods)}>
      <strong className={color}>{value>0?'+':''}{money(value)}</strong>
      <span className="block text-xs text-muted-foreground">结余率 {percent(value,line.limit)}</span>
    </button>
  }
  const selected = lines.filter(r => filter === '全部' || status(r) === filter)
    .sort((a,b) => sort === '超支优先' ? remaining(a)-remaining(b) : sort === '使用率' ?
      used(b)/(b.limit || 1)-used(a)/(a.limit || 1) : sort === '剩余最多' ? remaining(b)-remaining(a) : used(b)-used(a))
  const complete = periods.filter(p => p.month !== current && p.summary.limit)
  const now = new Date()
  const start = new Date(+current.slice(0,4), +current.slice(5)-1, day)
  const days = new Date(start.getFullYear(), start.getMonth()+1, 0).getDate()
  const elapsed = now.getDate() - day + 1 + (now.getDate() < day ? days : 0)
  const futureLimits = useMemo(() => {
    if (mode !== '年' || end !== current) return []
    const future = Array.from({length:12-periods.length},(_,i)=>shift(end,i+1))
    return analyze(future,day,budgets,categories,[],[],timeline).periods.map(p=>p.summary.limit).filter(v=>v>0)
  },[mode,end,current,periods.length,day,budgets,categories,timeline])
  const metrics = !props.picker && s.limit>0
    ? periodMetrics(mode,periods,s,year.summary,current,net,day,elapsed,props.incomplete,futureLimits) : null
  const excess = lines.filter(r => remaining(r)<0).sort((a,b)=>remaining(a)-remaining(b))
  const overrun = (line:Line) => <button key={line.id} onClick={()=>trace(line)}
    className="flex min-w-0 flex-1 items-center justify-between gap-2 py-1.5 text-left hover:underline">
    <span className="truncate"><BudgetIcon id={line.id}/>{line.name}</span>
    <strong className="shrink-0">已超支 {money(-remaining(line))} ›</strong>
  </button>
  const annual = periods.reduce((v,p) => v+p.summary.limit,0) + futureLimits.reduce((a,b)=>a+b,0)
  const activeCount = periods.filter(p=>p.summary.limit>0).length
  function metricNote(label:string) {
    if (label==='每日可用') return '本期剩余预算 ÷ 剩余 '+(days-elapsed+1)+' 天（含今天），最低为零。'
    if (label==='日均支出') return '已用 ÷ '+new Date(+end.slice(0,4),+end.slice(5),0).getDate()+' 天。'
    if (label==='月均可用') return '全年剩余预算 ÷ 剩余 '+(futureLimits.length+Number(periods[periods.length-1].summary.limit>0))+' 期（含本期），最低为零。'
    if (label.startsWith('月均')) return '按 '+activeCount+' 个有效预算月平均。'
    if (label.includes('预计')) return '预测金额未计入实际支出。'
    return ''
  }
  const planNote = months.length<12 ? '全年计划 '+money(annual)+'，含未来 '+futureLimits.length+' 个有效预算月，按各项截止月计算。下表仅列已生效月份。' : ''
  function estimateHelp(line?: Line) {
    const scope = mode === '月' ? year.periods : periods
    const dates = scope.filter(p => line ? p.lines.find(r=>r.id===line.id)?.estimated : p.summary.estimated)
      .map(p=>p.month)
    if (!dates.length && !line) return null
    const detail = dates.length
      ? '含估算额度的月份为 '+dates.join('、')+'。这些月份按最早可查的预算额度回算。'
      : '没有使用估算额度。'
    return <DashboardHelp title={line ? line.name+'预算说明' : '预算合计说明'}
      text={(mode==='月' && !props.yearStatus ? '年度累计' : '所选期间')+detail+'支出按实际交易计算。'}/>
  }
  return <div className="space-y-4 text-sm tabular-nums">
    {timeline && budgets.some(b => monthly(b) && !timeline.history[b.id]?.length) &&
      <p role="status">部分预算缺少变更记录，仅计入当前预算月，历史合计可能不完整。</p>}
    {viewer && props.picker && <p>查看者无法修改报销记录。</p>}
    {records.some(r => !r.valid) && <p className="text-amber-700 dark:text-amber-300">部分报销记录已暂停抵扣，请重新核对。</p>}
    {budgets.some(b => b.enabled && !monthly(b)) && <p>只显示月预算。</p>}
    {props.picker ? <Offsets ctx={{...props,result,money}} picker={props.picker}/> : <>
      {!s.limit && <p>所选期间没有生效的月预算。</p>}
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="font-medium">{remaining(s)<0?'已超支':'预算结余'}</h2>
            <strong className={'break-words text-2xl '+(remaining(s)<0?'text-red-600 dark:text-red-400':'')}>{figure(s,Math.abs(remaining(s)))}</strong>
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
          <span>{periods.every(p=>p.total || !p.summary.limit)?'总预算':periods.some(p=>p.total)?'各月预算合计':'分类预算合计'} {figure(s,s.limit)}{estimateHelp()}</span>
          <span>已用 {figure(s,used(s))} · {percent(used(s),s.limit)}</span>
          {s.offset>0 && <button className="underline underline-offset-4" onClick={()=>trace(s)}>报销 {money(s.offset)}</button>}
          {mode==='月' && end===current && <span>时间进度 {percent(elapsed,days)}</span>}
          {mode==='年' && months.length<12 && <button onClick={()=>trace(s,periods,planNote)}>全年计划 {money(annual)}</button>}
        </div>
        {excess.length>0 && <div role="status" aria-label="分类超支提醒"
          className="rounded-md bg-muted/60 px-2 text-xs text-expense md:text-sm">
          <div className="flex items-center gap-2">
            {overrun(excess[0])}
            {excess.length>1 && <button className="shrink-0 py-2 underline underline-offset-2" aria-expanded={expanded}
              onClick={()=>setExpanded(!expanded)}>
              {expanded?'收起':'共 '+excess.length+' 项'}
            </button>}
          </div>
          {expanded && excess.length>1 && <div className="grid max-h-48 divide-y overflow-y-auto overscroll-contain">
            {excess.slice(1).map(overrun)}
          </div>}
        </div>}
        {metrics && <dl className="grid grid-cols-3 gap-1 border-t pt-2 text-xs md:text-sm">
          {metrics.map(({label,value,warning})=><div key={label} className="min-w-0 text-center">
            <dt className={muted}>{label}</dt>
            <dd className={'mt-0.5 break-all font-semibold '+(warning && !props.incomplete ? 'text-expense':'')}>
              {props.incomplete || (props.yearStatus && label.startsWith('年度')) ? '—' : value===null ? '待估算' :
                <button className="hover:underline" onClick={()=>trace(s,label.startsWith('年度') ? year.periods : periods,
                  label+' '+money(value)+'。'+(mode==='年'?planNote:'')+metricNote(label))}>{money(value)}</button>}
            </dd>
          </div>)}
        </dl>}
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
                    <button onClick={()=>show(r)} className="text-left hover:underline"><BudgetIcon id={r.id}/>{r.name}{r.nested && ' · 子项'}</button>{estimateHelp(r)}
                  </th>
                  <td>{figure(r,r.limit)}</td>
                  <td>{figure(r,r.spent)}</td>
                  {s.offset>0 && <td>{r.offset?figure(r,r.offset):'—'}</td>}
                  {s.offset>0 && net && <td>{figure(r,used(r))}</td>}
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
              <div className="flex items-center gap-1">
                <button className="min-w-0 text-left" onClick={()=>show(r)}>
                <strong className="min-w-0 break-words"><BudgetIcon id={r.id}/>{r.name}{r.nested && ' · 子项'}</strong></button>
                {estimateHelp(r)}
                <button onClick={()=>show(r)} className={'ml-auto shrink-0 rounded-md px-2 py-1 text-xs '+tone(used(r),r.limit)}>{percent(used(r),r.limit)} · {r.txs.length} 笔 ›</button>
              </div>
              <div className="my-1.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                {figure(r,r.limit,periodName+'预算 ')}{figure(r,used(r),'已用 ')}
                {r.offset>0 && figure(r,r.offset,'报销 ')}
                {mode==='近12个月' && figure(r,remaining(r),'期间结余 ')}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="min-w-0 break-words"><p className={muted}>{monthLabel}结余</p>{balanceCell(lastRows.get(r.id),end)}</div>
                <div className="min-w-0 break-words"><p className={muted}>年度累计结余</p>{balanceCell(yearRows.get(r.id),yearLabel)}</div>
              </div>
            </div>)}
          </div>
        </Card>}
      </section>
      <UncoveredExpenses periods={periods} categories={categories} money={money} show={show}/>
      {props.yearStatus ? <p role="status" className={muted}>{props.yearStatus}</p>
        : <BalanceChart result={mode==='月'?year:result} used={used} money={money}/>}
      <div className="space-y-3">
        {mode==='年' && <details className="space-y-3 rounded-xl border bg-card p-4"><summary className="cursor-pointer font-medium">分类月度使用率</summary>
          {lines.map(r=>({r,count:complete.filter(p=>p.lines.some(l=>l.id===r.id && remaining(l)<0)).length})).sort((a,b)=>b.count-a.count).map(({r,count})=>
            <div key={r.id}><div className="mb-1 flex justify-between"><span><BudgetIcon id={r.id}/>{r.name}</span><span className={muted}>已结束月份超支 {count} 次</span></div>
              <div className="grid grid-cols-3 gap-1 sm:grid-cols-6 xl:grid-cols-12">{periods.map(p=>{
                const l=p.lines.find(item=>item.id===r.id)
                return <button key={p.month} disabled={!l} onClick={()=>l && show({...l,name:p.month+' · '+l.name})} className={'rounded py-2 text-xs '+(l?tone(used(l),l.limit):'bg-muted')}>{p.month.slice(5)}月<br/>{l?percent(used(l),l.limit):'0'}</button>
              })}</div></div>)}</details>}
      </div>
    </>}
    {detail && <BudgetTrace trace={detail} net={net} money={money} incomplete={props.incomplete} close={()=>setDetail(undefined)}/>}
  </div>
}
