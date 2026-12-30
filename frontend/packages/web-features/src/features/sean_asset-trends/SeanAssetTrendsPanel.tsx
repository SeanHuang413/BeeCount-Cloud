import { RecordIcon } from '../sean_shared/RecordIcon'
import { useId, useMemo, useState } from 'react'
import type { NetWorthHistorySeriesItem as Point } from '@beecount/api-client'
import { Card, Dialog, DialogContent, DialogDescription, DialogTitle } from '@beecount/ui'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { DashboardHelp } from '../sean_dashboard/Help'
import type { Period } from '../sean_dashboard/period'
import { SeanAssetAudit, SeanAssetSnapshots } from '../sean_finance/SeanAssetAudit'
import { financeMoney as money } from '../sean_finance/format'
import { assetWindow } from './assetTrend'

type Props = { token?: string; period: Period; series: Point[]; point?: Point; currency: string; masked: boolean }
const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })
const lines = [
  { key: 'net_worth', name: '净资产', color: '#0d9488' },
  { key: 'assets', name: '总资产', color: '#3b82f6' },
  { key: 'debt', name: '总负债', color: '#ea580c' },
] as const

export function SeanAssetTrendsPanel({ token, period, series, point, currency, masked }: Props) {
  const gradient = 'worth' + useId().replace(/:/g, '')
  const [range, setRange] = useState(12)
  const [visible, setVisible] = useState({ net_worth: true, assets: false, debt: false })
  const [dialog, setDialog] = useState<'months' | 'snapshots' | null>(null)
  const [month, setMonth] = useState<string | null>(null)
  const { data, rows, growth, highest, lowest } = useMemo(
    () => assetWindow(series, point, period.bucket, range, period.annual),
    [series, point, period.bucket, range, period.annual])
  const current = period.current ? period.bucket : null
  const single = lines.filter(line => visible[line.key]).length === 1
  const span = data[0].bucket + ' 至 ' + period.bucket
  function selectMonth(bucket: string) {
    setDialog(null)
    setMonth(bucket)
  }
  function dot(color: string, label: string) {
    return ({ cx, cy, payload }: { cx?: number; cy?: number; payload?: { bucket: string; net_worth: number | null } }) => {
      if (!payload || cx == null || cy == null || payload.net_worth == null) return <g key={payload?.bucket} />
      const bucket = payload.bucket
      return <g key={bucket} role="button" tabIndex={0} className="cursor-pointer"
        aria-label={bucket + ' ' + label + '变动核对'} onClick={() => selectMonth(bucket)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectMonth(bucket) } }}>
        <circle cx={cx} cy={cy} r={10} fill="transparent" />
        <circle cx={cx} cy={cy} r={bucket === current ? 4 : 2.5} stroke={color} strokeWidth={2}
          fill={bucket === current ? 'hsl(var(--card))' : color} />
      </g>
    }
  }
  return <Card className="min-w-0 space-y-2 p-3 md:p-5">
    <div className="flex flex-wrap items-center justify-between">
      <h2 className="inline-flex items-center font-semibold">净资产趋势
        <DashboardHelp title="净资产趋势" text="历史取月度资产负债表，本月取实时账户余额。增长率以区间首月净资产绝对值为分母，缺少首末数据或首月为零时不计算。年度模式限所选年份。负债曲线显示欠款绝对值，点月份核对明细。" />
      </h2>
      {!masked && <div className="flex rounded-lg bg-muted p-1">
        {[3, 6, 12].map(n => <button key={n} type="button" aria-pressed={range === n}
          className="rounded-md px-2 py-1.5 text-xs font-medium aria-pressed:bg-card aria-pressed:shadow-sm"
          onClick={() => setRange(n)}>{n}个月</button>)}
      </div>}
    </div>
    {masked ? <p>••••</p> : <>
      <div className="flex flex-wrap items-center justify-between text-xs text-muted-foreground">
        <span>{span} · {currency}{current && ' · 本月未结束'}</span>
        {rows.length !== data.length && <span>仅有 {rows.length} 个月数据，缺失或异币月份留空，可到月报补齐</span>}
      </div>
      {rows.length > 0 && <>
        <div className="grid grid-cols-2 sm:grid-cols-[0.8fr_1fr_1fr] gap-1 rounded-lg bg-muted/50 px-2 py-2 text-xs tabular-nums [overflow-wrap:anywhere]">
          <div className="max-sm:col-span-2 max-sm:flex max-sm:items-center max-sm:justify-between"><span className="text-muted-foreground">增长率</span>
            <strong className="mt-1 block text-sm">{growth == null ? '—' : (growth > 0 ? '+' : '') + growth.toFixed(1) + '%'}</strong>
          </div>
          {[highest, lowest].map((row, i) => <div key={i}>
            <span className="text-muted-foreground">{i ? '最低' : '最高'} · {row?.bucket.slice(2)}</span>
            <strong className="mt-1 block text-sm">{row && money(row.net_worth, currency)}</strong>
          </div>)}
        </div>
        <div className="flex flex-wrap gap-2">
          {lines.map(({ key, color, name }) => <button key={key} type="button" aria-pressed={visible[key]}
            disabled={visible[key] && single} className="inline-flex min-h-8 items-center gap-1 px-1 text-xs aria-[pressed=false]:text-muted-foreground"
            onClick={() => setVisible(old => ({ ...old, [key]: !old[key] }))}>
            <span className="size-2.5 rounded-full border-2" style={{ borderColor: color, backgroundColor: visible[key] ? color : undefined }} />{name}
          </button>)}
        </div>
        <div className="h-44 md:h-52">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 10, right: 12, bottom: 2, left: 0 }}>
              <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={lines[0].color} stopOpacity={0.17} />
                <stop offset="100%" stopColor={lines[0].color} stopOpacity={0.01} />
              </linearGradient></defs>
              <CartesianGrid vertical={false} strokeDasharray="3 4" opacity={0.3} />
              <XAxis dataKey="bucket" height={24} tickLine={false} fontSize={11} minTickGap={10} tickFormatter={v => v.slice(2)} />
              <YAxis width={46} tickFormatter={v => compact.format(v)} fontSize={11} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ background: 'hsl(var(--card))', fontSize: 12, borderRadius: 8 }}
                formatter={value => money(Number(value), currency)} />
              {lines.map(({ key, name, color }) => !visible[key] ? null : key === 'net_worth'
                ? <Area key={key} name={name} dataKey={key} type="monotone" stroke={color} strokeWidth={2.5}
                    fill={'url(#' + gradient + ')'} fillOpacity={1} dot={dot(color, name)} activeDot={false} isAnimationActive={false} />
                : <Line key={key} name={name} dataKey={key} type="monotone" stroke={color} strokeWidth={2}
                    dot={dot(color, name)} activeDot={false} isAnimationActive={false} />)}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </>}
      <div className="flex items-center justify-between text-sm">
        {token && <button type="button" className="min-h-9 hover:underline" onClick={() => setDialog('snapshots')}>月度资产快照</button>}
        {!!rows.length && <button type="button" className="min-h-9 font-medium hover:underline" onClick={() => setDialog('months')}>逐月数据 →</button>}
      </div>
      {dialog && <Dialog open onOpenChange={v => !v && setDialog(null)}>
        <DialogContent className="max-h-[85dvh] min-w-0 overflow-y-auto p-4 sm:max-w-3xl">
          <DialogTitle>{dialog === 'months' ? '月末累计资产' : '资产快照'}</DialogTitle>
          <DialogDescription>{dialog === 'months' ? span + ' · 点击月份核对期初、增减及期末余额。' : '真实采集记录，独立于月报曲线。'}</DialogDescription>
          {dialog === 'snapshots' && token ? <SeanAssetSnapshots token={token} /> : <>
<div className="space-y-2 md:hidden">{[...rows].reverse().map((row) => <button type="button" onClick={() => selectMonth(row.bucket)} key={row.bucket} className="w-full rounded-xl border bg-muted/15 p-3 text-left [overflow-wrap:anywhere] hover:bg-muted/30"><p className="font-semibold"><RecordIcon kind="month" />{row.bucket}{row.bucket === current && " · 未结束"}</p><div className="mt-1 border-b pb-3"><p className="text-xs text-muted-foreground">净资产</p><p className="mt-1 break-all font-mono font-semibold text-foreground">{money(row.net_worth, currency)}</p></div><div className="mt-1 grid grid-cols-2 gap-4"><div className="min-w-0"><p className="text-xs text-muted-foreground">资产</p><p className="mt-1 break-all font-mono text-income">{money(row.assets, currency)}</p></div><div className="min-w-0 text-right"><p className="text-xs text-muted-foreground">负债</p><p className="mt-1 break-all font-mono text-expense">-{money(Math.abs(row.liabilities), currency)}</p></div></div></button>)}</div><div className="hidden md:block"><div className="grid grid-cols-4 gap-3 border-b pb-2 text-xs font-medium text-muted-foreground"><span>月份</span><span className="text-foreground">净资产</span><span className="text-income">资产</span><span className="text-expense">负债</span></div>{[...rows].reverse().map((row) => <button type="button" onClick={() => selectMonth(row.bucket)} key={row.bucket} className="grid w-full grid-cols-4 gap-3 border-b py-3 text-left text-sm [overflow-wrap:anywhere] hover:bg-muted/30"><span><RecordIcon kind="month" />{row.bucket}{row.bucket === current && " · 未结束"}</span><span className="text-foreground">{money(row.net_worth, currency)}</span><span className="text-income">{money(row.assets, currency)}</span><span className="text-expense">-{money(Math.abs(row.liabilities), currency)}</span></button>)}</div>
          </>}
        </DialogContent>
      </Dialog>}
      {token && month && <SeanAssetAudit key={month} token={token} month={month} onClose={() => setMonth(null)} />}
    </>}
  </Card>
}
