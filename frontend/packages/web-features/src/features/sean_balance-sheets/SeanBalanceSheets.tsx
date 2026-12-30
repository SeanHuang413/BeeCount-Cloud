import { RecordIcon } from '../sean_shared/RecordIcon'
import { useCallback, useEffect, useState } from 'react'
import { ApiError, checkBalanceSheets, clearReportReads, fetchBalanceSheets, previewBalanceSheet,
  type SheetOperation, type BalanceSheet, type SheetHistory, type SheetValues } from '@beecount/api-client'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@beecount/ui'
import { CalendarPlus, Calculator, ChevronRight, Files, MoreHorizontal, RefreshCw, Search } from 'lucide-react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { financeMoney } from '../sean_finance/format'
import { gainColor } from '../sean_investment/format'
import { DashboardHelp } from '../sean_dashboard/Help'

import { SheetAccounts } from './SheetAccounts'
import { SheetEditor } from './SheetEditor'

const source = (row: BalanceSheet) => row.correction ? '归档修正版' : row.source === 'manual' ? '手动重算'
  : row.source === 'fill' ? '历史补齐' : row.archived_at ? '月末归档' : '本月预览'

const fields = {
  net: '净资产', assets: '总资产', debt: '总负债', ratio: '资产负债率',
  liquid: '流动资产', investment: '投资资产', term: '定期本金', other: '其他资产',
}
type Field = keyof SheetValues
const keys = Object.keys(fields) as Field[]
const previous = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7)
}

function Metric({ row, before, field }: { row: BalanceSheet; before?: BalanceSheet; field: Field }) {
  const n = row.values?.[field]
  const last = before?.currency === row.currency ? before.values?.[field] : null
  if (n == null) return <span className="text-muted-foreground">—</span>
  const delta = last == null ? null : Number((n - last).toFixed(2))
  const format = (v: number) => field === 'ratio' ? v.toFixed(2) + '%' : financeMoney(v, row.currency)
  const reverse = field === 'debt' || field === 'ratio'
  return <span className="block break-all tabular-nums">
    <span className="font-semibold">{format(n)}</span>
    {delta != null && <span className={'block text-xs ' + gainColor(reverse ? -delta : delta)}>
      {delta === 0 ? '持平' : (delta > 0 ? '+' : '') + (field === 'ratio' ? delta + ' 个百分点' : format(delta))}
      {field !== 'ratio' && last != null && last > 0 && delta !== 0 && ' (' + (delta / last * 100).toFixed(1) + '%)'}
    </span>}
  </span>
}

type View = Field | 'overview' | 'composition'
const colors = { net: '#0d9488', assets: '#3b82f6', debt: '#e58a23', ratio: '#db2777',
  liquid: '#0891b2', investment: '#8b5cf6', term: '#16a34a', other: '#d97706' }

function Overview({ row, before, view, onSelect }: {
  row: BalanceSheet; before?: BalanceSheet; view?: View; onSelect?: (field: Field) => void
}) {
  return <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
    {keys.map(k => {
      const content = <>
        <span className="block text-xs text-muted-foreground">{fields[k]}</span>
        <Metric row={row} before={before} field={k} />
      </>
      const style = 'space-y-1 rounded-xl border p-3 ' + (view === k || (!view && k === 'net') ? 'border-primary/60 bg-primary/5' : 'bg-card')
      return onSelect ? <button key={k} aria-label={fields[k] + '趋势'} aria-pressed={view === k}
        className={style + ' text-left hover:border-primary/60'} onClick={() => onSelect(k)}>{content}</button>
        : <div key={k} className={style}>{content}</div>
    })}
  </div>
}

function Detail({ row, before, edit, last }: { edit: (op: SheetOperation) => void; last: string; row: BalanceSheet; before?: BalanceSheet }) {
  return <DialogContent className="max-h-[86dvh] max-w-4xl overflow-y-auto overscroll-contain p-4 text-sm">
    <DialogHeader className="pr-6">
      <DialogTitle>{row.month} · {source(row)}</DialogTitle>
      <DialogDescription>{row.source ? '计算 ' : '采集 '}{row.observed_at.replace('T', ' ').slice(0, 19)} · {row.timezone}
        {!row.source && row.archived_at && ' · 归档 ' + row.archived_at.replace('T', ' ').slice(0, 19)}</DialogDescription>
    </DialogHeader>
    {row.archived_at && <div className="flex flex-wrap gap-2">
      {row.source && !row.correction
        ? <Button size="sm" onClick={() => edit({ mode: 'range', start: row.month, end: last })}>重新计算</Button>
        : <Button size="sm" onClick={() => edit({ mode: 'adjust', start: row.month })}>重算并修正</Button>}
      {row.correction && <Button variant="outline" size="sm" onClick={() => edit({ mode: 'restore', start: row.month })}>恢复原始归档</Button>}
    </div>}
    {row.warnings.map(w => <p key={w} className="text-amber-700 dark:text-amber-400">{w}</p>)}
    <Overview row={row} before={before} />
    <SheetAccounts row={row} before={before} />
  </DialogContent>
}

function Trend({ months, rows, currency, view, change }: {
  months: string[]; rows: Map<string, BalanceSheet>; currency: string; view: View; change: (v: View) => void
}) {
  const series: Field[] = view === 'overview' ? ['net', 'assets', 'debt']
    : view === 'composition' ? ['liquid', 'investment', 'term', 'other'] : [view]
  const ratio = view === 'ratio'
  const points = months.slice().reverse().map(month => {
    const r = rows.get(month)
    return { month, ...(r?.currency === currency ? r?.values : {}) }
  })
  const count = points.filter(p => series.some(k => p[k] != null)).length
  return <section className="space-y-3 rounded-xl border bg-card p-3">
    <div className="flex flex-wrap items-center gap-1">
      <h2 className="font-semibold">财富趋势{!ratio && currency && ' · ' + currency}</h2>
      <DashboardHelp title="财富趋势说明" text="点击上方指标可单独查看趋势。近几个月均含本月预览。今年从 1 月起算。只绘制相同币种的有效金额，缺月不连线。预览会随交易变化。" />
      <span className="ml-auto text-xs text-muted-foreground">{count} / {months.length} 个月有数据</span>
    </div>
    <div className="flex flex-wrap gap-1">
      {(['overview', 'composition', 'ratio'] as const).map((v, i) =>
        <Button key={v} size="sm" className="px-2 text-xs" aria-pressed={view === v}
          variant={view === v ? 'default' : 'outline'} onClick={() => change(v)}>
          {['资产总览', '资产构成', '资产负债率'][i]}
        </Button>)}
    </div>
    {!count ? <p className="py-6 text-center text-muted-foreground">暂无可绘制的资产数据</p> : <>
    <div className="h-64 min-w-0 overflow-hidden">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points}>
          <CartesianGrid vertical={false} strokeOpacity={0.25} />
          <XAxis dataKey="month" tickFormatter={m => rows.get(m)?.archived_at === null ? m + ' 预览' : m} fontSize={11} minTickGap={15} />
          <YAxis width={56} fontSize={11} tickFormatter={v => ratio ? v + '%' : Math.abs(v) >= 10000 ? +(v / 10000).toFixed(1) + '万' : String(v)} />
          <Tooltip labelFormatter={m => String(m) + (rows.get(String(m))?.archived_at === null ? ' · 本月预览' : '')} formatter={v => ratio ? Number(v).toFixed(2) + '%' : financeMoney(Number(v), currency)} contentStyle={{ background: 'hsl(var(--card))' }} />
          <Legend />
          {series.map((k, i) => <Line key={k} dataKey={k} name={fields[k]}
            stroke={colors[k]} connectNulls={false} strokeWidth={i === 0 ? 3 : 2} dot={{ r: 3 }} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
    {count === 1 && <p className="text-center text-xs text-muted-foreground">目前只有一个月的数据，相邻月份有数据后将显示曲线。</p>}
    </>}
  </section>
}

function Archive({ data, open, preview }: { data: SheetHistory; open: (r: BalanceSheet) => void; preview?: BalanceSheet }) {
  const rows = new Map(data.rows.map(r => [r.month, r]))
  const [range, setRange] = useState('6')
  const [view, setView] = useState<View>('overview')
  if (preview?.month === data.month) rows.set(data.month, preview)
  const months: string[] = []
  const earliest = data.rows[data.rows.length - 1]?.month ?? data.month
  const limit = range === 'year' ? Number(data.month.slice(5)) : range === 'all' ? Infinity : Number(range)
  for (let m = data.month; months.length < limit; m = previous(m)) {
    if (range === 'all' && m < earliest) break
    months.push(m)
  }
  const latest = rows.get(data.month) ?? data.rows.find(r => months.includes(r.month))
  const label = (m: string) => m === data.month ? '预览不可用' : '缺少月末归档'
  return <>
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
      {latest && <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="flex flex-wrap items-center gap-2">
          <span className="text-base font-semibold tabular-nums">{latest.month}</span>
          <span className="rounded-md border bg-card px-2 py-0.5 text-xs text-muted-foreground">{source(latest)}</span>
          <span className="text-xs text-muted-foreground">{latest.currency || '币种待核对'}</span>
        </h2>
        <button className="ml-auto inline-flex items-center py-1 text-xs font-medium hover:underline lg:ml-0 lg:border-l lg:pl-3"
          onClick={() => open(latest)}>账户明细<ChevronRight aria-hidden className="h-3.5 w-3.5" /></button>
      </div>}
      <div className="grid grid-cols-5 gap-0.5 rounded-xl bg-muted p-1 sm:w-fit lg:ml-auto" role="group" aria-label="月报范围">
        {['3', '6', '12', 'year', 'all'].map(n =>
          <button key={n} type="button" aria-pressed={range === n} onClick={() => setRange(n)}
            className={'h-8 whitespace-nowrap rounded-lg text-xs transition-colors sm:px-4 sm:text-sm ' +
              (range === n ? 'bg-card font-semibold text-foreground shadow-sm ring-1 ring-border' : 'text-muted-foreground hover:text-foreground')}>
            {n === 'year' ? '今年' : n === 'all' ? '全部' : n + '个月'}
          </button>)}
      </div>
    </div>
    {latest && <>
      {latest.warnings.map(w => <p key={w} className="text-amber-700 dark:text-amber-400">{w}</p>)}
      <Overview view={view} onSelect={setView} row={latest} before={rows.get(previous(latest.month))} />
    </>}
    <Trend view={view} change={setView} months={months} rows={rows} currency={latest?.currency || ''} />
      <div className="flex items-center gap-1">
        <h2 className="font-semibold">月度明细</h2>
        <DashboardHelp title="月度明细说明" text="金额下方为环比，仅比较相邻且同币种的月份。负债减少视作改善。点击月份查看明细。补档只使用月末快照，不覆盖已有归档。" />
      </div>
      <div className="hidden overflow-x-auto rounded-xl border lg:block">
        <table className="w-full whitespace-nowrap text-right text-xs xl:text-sm">
          <thead className="bg-muted/50"><tr>{['月份', ...keys.map(k => fields[k])].map(h =>
            <th key={h} className="px-2 py-3 font-medium first:text-left">{h}</th>)}</tr></thead>
          <tbody>{months.map(m => {
            const r = rows.get(m)
            return <tr key={m} className="border-t hover:bg-muted/30">
              <th className="p-2 text-left">{r ? <button className="hover:underline" onClick={() => open(r)}><RecordIcon kind="month" />{m}<span className="block text-xs font-normal">{r.currency} {source(r)} {data.stale?.includes(m) ? '流水已变更' : r.warnings.length > (r.source ? 1 : 0) && '待核对'}</span></button> : m}</th>
              {r ? keys.map(k => <td key={k} className="px-2 py-3"><Metric row={r} before={rows.get(previous(m))} field={k} /></td>)
                : <td colSpan={keys.length} className="px-3 text-left text-muted-foreground">{label(m)}</td>}
            </tr>
          })}</tbody>
        </table>
      </div>
      <div className="space-y-3 lg:hidden">{months.map(m => {
        const r = rows.get(m)
        return r ? <button key={m} className="block w-full rounded-xl border bg-card p-3 text-left" onClick={() => open(r)}>
          <span className="flex justify-between font-semibold"><span><RecordIcon kind="month" />{m} · {r.currency}</span><span>{source(r) + ' · '}{data.stale?.includes(m) ? '流水已变更 · ' : r.warnings.length > (r.source ? 1 : 0) && '待核对 · '}明细 ›</span></span>
          <span className="mt-3 grid grid-cols-2 gap-3">{keys.map(k => <span key={k}>
            <span className="text-xs text-muted-foreground">{fields[k]}</span><Metric row={r} before={rows.get(previous(m))} field={k} />
          </span>)}</span>
        </button> : <p key={m} className="text-muted-foreground"><RecordIcon kind="month" />{m} · {label(m)}</p>
      })}</div>
  </>
}

export function SeanBalanceSheets({ token }: { token: string }) {
  const [requested, setRequested] = useState(() => typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('month'))
  const [data, setData] = useState<SheetHistory>()
  const [preview, setPreview] = useState<BalanceSheet>()
  const [operation, setOperation] = useState<SheetOperation>()
  const [dismissed, dismiss] = useState(false)
  const [detail, open] = useState<BalanceSheet>()
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const load = useCallback(async (action: 'list' | 'preview' | 'check') => {
    setBusy(true)
    setMessage('')
    try {
      clearReportReads('/sean-finance/balance-sheets')
      if (action === 'preview') {
        const current = await previewBalanceSheet(token)
        setPreview(current)
        open(current)
      }
      else {
        const result = action === 'check' ? await checkBalanceSheets(token) : null
        const history = await fetchBalanceSheets(token)
        setData(history)
        dismiss(false)
        setPreview(undefined)
        setPreview(await previewBalanceSheet(token))
        if (result) setMessage(result.created ? '已补档 ' + result.created + ' 个月。' : '没有可补档的月份。')
      }
    } catch (error) {
      const code = error instanceof ApiError ? error.status : 0
      setMessage(code === 404 ? '月报接口未加载，请检查后端版本。'
        : code === 403 ? '当前账号没有此操作权限。' : code === 401 ? '登录已过期，请重新登录。'
        : code ? '月报请求失败（' + code + '），请重试。' : '无法连接月报服务，请重试。')
    } finally { setBusy(false) }
  }, [token])
  useEffect(() => { void load('list') }, [load])
  useEffect(() => {
    if (!requested || busy || !data) return
    const row = requested === data.month ? preview : data.rows.find(r => r.month === requested)
    if (row) open(row)
    else if (requested < data.month) setMessage(requested + ' 缺少月报，可使用一键补齐。')
    setRequested(null)
  }, [data, requested, busy, preview])
  const last = data ? previous(data.month) : ''
  const batch = () => setOperation({ mode: 'range', start: data?.stale?.[0] ?? data?.rows[data.rows.length - 1]?.month ?? last, end: last })
  return <div className="mx-auto max-w-[1440px] space-y-2 text-sm sm:space-y-4">
    <header className="flex items-center justify-between gap-1 sm:flex-wrap sm:gap-3">
      <div className="flex items-center sm:gap-1">
        <h1 className="text-base font-bold sm:text-lg md:text-2xl">月度资产负债表</h1>
        <DashboardHelp title="月度资产负债表说明" text={
          (data?.timezone ? '时区 ' + data.timezone + '。' : '') +
          '一键补齐按历史流水推算，点击月份可单独重算或修正归档。月末 23:59 采集，每月 1 日 00:05 起归档。核对并补档只补缺失月份。跨账本统计，投资取投资账户余额，定期本金从关联账户分列，均已计入总资产。缺失数据显示为 —。'
        } />
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" title="刷新月报" aria-label="刷新月报" disabled={busy} onClick={() => load('list')}>
          <RefreshCw className={'h-4 w-4 ' + (busy ? 'animate-spin' : '')} />
        </Button>
        <Button size="sm" className="hidden gap-1.5 bg-amber-400 text-slate-950 hover:bg-amber-300 sm:inline-flex"
          disabled={busy || !data} onClick={() => setOperation({ mode: 'fill' })}>
          <CalendarPlus className="h-4 w-4" />一键补齐
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="outline" className="h-8 w-8 bg-card" aria-label="更多月报操作" title="更多月报操作" disabled={busy}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-40">
            <DropdownMenuItem className="gap-2 sm:hidden" disabled={!data} onSelect={() => setOperation({ mode: 'fill' })}>
              <CalendarPlus className="h-4 w-4" />一键补齐
            </DropdownMenuItem>
            <DropdownMenuItem className="gap-2" disabled={!data} onSelect={batch}>
              <Calculator className="h-4 w-4" />批量重算
            </DropdownMenuItem>
            <DropdownMenuItem className="gap-2" onSelect={() => void load('preview')}>
              <Search className="h-4 w-4" />本月预览
            </DropdownMenuItem>
            <DropdownMenuItem className="gap-2" onSelect={() => void load('check')}>
              <Files className="h-4 w-4" />核对并补档
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
    {(busy || message) && <p role="status">{busy ? '正在核对资产明细…' : message}</p>}
    {!!data?.stale?.length && !dismissed && <aside className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
      <p>历史流水已变化，{data.stale.length} 个月需核对。正式归档可在月份详情中单独修正。</p>
      <details><summary className="cursor-pointer">查看影响范围</summary>{data.stale.join('、')}</details>
      <Button size="sm" disabled={busy} onClick={batch}>重算推算月份</Button>
      <Button size="sm" variant="ghost" onClick={() => dismiss(true)}>暂不处理</Button>
    </aside>}
    {operation && <SheetEditor token={token} initial={operation} last={last} close={count => {
      setOperation(undefined)
      if (count) void load('list').then(() => setMessage(old => old || '已更新 ' + count + ' 个月。'))
    }} />}
    {data && <Archive data={data} preview={preview} open={open} />}
    <Dialog open={!!detail} onOpenChange={v => { if (!v) open(undefined) }}>
      {detail && <Detail last={last} edit={op => { open(undefined); setOperation(op) }} row={detail} before={data?.rows.find(r => r.month === previous(detail.month))} />}
    </Dialog>
  </div>
}
