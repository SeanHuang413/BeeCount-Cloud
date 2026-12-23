import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '@beecount/ui'
import { financeMoney } from '../sean_finance/format'
import { localReportDay } from '../sean_shared/reportData'
import { categorySeries, type CategoryGroup } from './categorySeries'
import type { analyzePeriod, Period } from './period'
import { DashboardHelp } from './Help'

type Props = {
  report: ReturnType<typeof analyzePeriod>
  period: Period
  currency: string
  cutoff?: string
  masked: boolean
  onDetails: (title: string, rows: CategoryGroup['items']) => void
}

const colors = ['#2563eb', '#ea580c', '#0d9488', '#9333ea', '#db2777', '#0891b2', '#ca8a04']
const color = (index: number) => colors[index] ?? `hsl(${Math.round(index * 137.5) % 360} 65% 48%)`
const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })
const modes = ['支出', '收入'] as const
type Mode = typeof modes[number]

export function CategoryTrend({ report, period, currency, cutoff, masked, onDetails }: Props) {
  const [mode, setMode] = useState<Mode>('支出')
  const [choices, setChoices] = useState<Partial<Record<Mode, string[]>>>({})
  const [expanded, setExpanded] = useState(false)
  const groups = mode === '支出' ? report.expensesRank : report.incomesRank
  const total = mode === '支出' ? report.expense : report.income
  const selected = useMemo(() => new Set(choices[mode] ?? groups.slice(0, 5).map(g => g.id)), [choices, mode, groups])
  const series = useMemo(() => groups.map((group, index) => ({ ...group, color: color(index) }))
    .filter(group => selected.has(group.id)), [groups, selected])
  const points = useMemo(() => categorySeries(series, period, cutoff), [series, period, cutoff])
  const money = (amount: number) => financeMoney(amount, currency)
  function toggle(id: string) {
    const next = new Set(selected)
    if (!next.delete(id)) next.add(id)
    setChoices({ ...choices, [mode]: [...next] })
  }
  return <Card className="min-w-0 space-y-2 p-3 md:space-y-3 md:p-5 lg:col-span-2">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <h2 className="inline-flex items-center font-semibold">分类收支趋势
        <DashboardHelp title="分类收支趋势" text="默认勾选金额最高的五个分类。点色点切换曲线，点分类名查看整个期间，点曲线节点查看当日或当月明细。占比按全部同类收支计算。" />
      </h2>
      <div className="flex rounded-lg bg-muted p-1">
        {modes.map(label => <button type="button" key={label} aria-pressed={mode === label}
          className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
          onClick={() => { setMode(label); setExpanded(false) }}>{label}</button>)}
      </div>
    </div>
    {masked ? <p>••••</p> : <>
      <div className="grid grid-cols-2 gap-2">
        {modes.map(label => {
          const expense = label === '支出'
          return <div key={label} className="min-w-0 rounded-lg bg-muted/50 px-3 py-2">
            <div className="text-xs text-muted-foreground">{label}{cutoff ? '已读取' : '合计'} · {expense ? report.expenses.length : report.incomes.length} 笔</div>
            <strong className={'block tabular-nums [overflow-wrap:anywhere] md:text-lg ' + (expense ? 'text-expense' : 'text-income')}>
              {money(expense ? report.expense : report.income)}
            </strong>
          </div>
        })}
      </div>
      {!groups.length ? <p className="py-4 text-center text-sm text-muted-foreground">暂无{mode}记录</p> : <>
        <div className="flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
          <span>{period.annual ? period.year + ' 年 · 按月' : period.bucket + ' · 按日'} · {currency}</span>
          <span>已选 {series.length} / {groups.length} 个分类</span>
        </div>
        {cutoff && <p className="text-xs text-expense">仅汇总已读取记录，曲线中不完整的日期或月份留空。</p>}
        {!series.length ? <p className="py-3 text-sm">请勾选分类查看曲线</p> :
          <div className="h-44 min-w-0 md:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ top: 10, right: 14, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 4" opacity={0.3} />
                <XAxis dataKey="label" fontSize={11} minTickGap={10} height={24} tickLine={false} />
                <YAxis width={46} fontSize={11} tickFormatter={value => compact.format(value)} axisLine={false} tickLine={false} />
                <Tooltip formatter={v => money(Number(v))} contentStyle={{ background: 'var(--background)', fontSize: 12, borderRadius: 8 }} />
                {series.map((group, index) => <Line key={group.id} name={group.label} dataKey={'values.' + index}
                  type="monotone" stroke={group.color} strokeWidth={2} isAnimationActive={false} activeDot={false}
                  dot={({ cx, cy, payload, index: i }) => {
                    const date = payload.key as string
                    if (cy == null || !payload.values[index]) return <g key={i} />
                    const open = () => onDetails(group.label + ' · ' + date,
                      group.items.filter(tx => localReportDay(tx.happened_at).startsWith(date)))
                    return <g key={i} role="button" tabIndex={0} className="cursor-pointer" aria-label={group.label + ' ' + date + ' 明细'}
                      onClick={open} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } }}>
                      <circle cx={cx} cy={cy} r={7} fill="transparent" />
                      <circle cx={cx} cy={cy} r={3} fill={group.color} />
                    </g>
                  }} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>}
        <div className="divide-y border-t text-sm tabular-nums">
          {(expanded ? groups : groups.slice(0, 5)).map((group, i) => <div key={group.id} className="flex items-center">
            <button type="button" aria-label={'显示' + group.label + '曲线'} aria-pressed={selected.has(group.id)}
              className="flex size-10 shrink-0 items-center justify-center" onClick={() => toggle(group.id)}>
              <span className="size-3.5 rounded-full border-2" style={{ borderColor: color(i), backgroundColor: selected.has(group.id) ? color(i) : undefined }} />
            </button>
            <button type="button" className="grid min-h-11 min-w-0 flex-1 grid-cols-[1fr_auto_auto] items-center gap-1 text-left hover:bg-muted/50 md:gap-4"
              onClick={() => onDetails(group.label, group.items)}>
              <span className="min-w-0 [overflow-wrap:anywhere]">{group.label} <span className="whitespace-nowrap text-xs text-muted-foreground">{group.items.length} 笔</span></span>
              <span className="max-w-[34vw] text-right font-medium [overflow-wrap:anywhere]">{money(group.amount)}</span>
              <span className="w-14 text-right text-xs text-muted-foreground md:w-20 md:text-sm">{total ? (group.amount / total * 100).toFixed(2) + '%' : '—'}</span>
            </button>
          </div>)}
        </div>
        {groups.length > 5 && <button type="button" className="w-full py-2 text-sm font-medium hover:underline" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>{expanded ? '收起分类' : '展开全部 ' + groups.length + ' 个分类'}</button>}
      </>}
    </>}
  </Card>
}
