import { useId, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '@beecount/ui'
import { financeMoney } from '../sean_finance/format'
import { DashboardHelp } from './Help'
import type { analyzePeriod, Period } from './period'

type Month = ReturnType<typeof analyzePeriod>['trend'][number]
type Props = {
  months: Month[]
  period: Period
  currency: string
  masked: boolean
  onMonth: (month: Month) => void
  onTable: () => void
}

const lines = [
  { key: 'income', name: '收入', color: 'rgb(var(--income-rgb))' },
  { key: 'expense', name: '支出', color: 'rgb(var(--expense-rgb))' },
  { key: 'net', name: '结余', color: '#818cf8' },
] as const
const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })

export function FlowTrend({ months, period, currency, masked, onMonth, onTable }: Props) {
  const id = useId().replace(/:/g, '')
  const [visible, setVisible] = useState({ income: true, expense: true, net: false })
  const count = lines.filter(({ key }) => visible[key]).length
  const current = period.current ? period.bucket : null

  function dot(color: string, name: string) {
    return ({ cx, cy, payload }: { cx?: number; cy?: number; payload?: Month }) => {
      if (cx == null || cy == null || !payload || payload.income == null) return <g key={payload?.bucket} />
      const unfinished = payload.bucket === current
      return <g key={payload.bucket} tabIndex={0} role="button" className="cursor-pointer"
        aria-label={payload.bucket + ' ' + name + ' · 查看收支明细'}
        onClick={() => onMonth(payload)}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onMonth(payload) }
        }}>
        <circle cx={cx} cy={cy} r={10} fill="transparent" />
        <circle cx={cx} cy={cy} r={unfinished ? 4 : 2.5} fill={unfinished ? 'hsl(var(--card))' : color}
          stroke={color} strokeWidth={unfinished ? 2 : 1} />
      </g>
    }
  }

  return <Card className="min-w-0 space-y-1 p-3 md:space-y-2 md:p-5">
    <div className="flex items-center justify-between">
      <h2 className="inline-flex items-center font-semibold">收支趋势
        <DashboardHelp title="收支趋势" text="按当前账本统计，不含转账和不计入统计的交易。点击图例切换曲线，点击节点查看当月收支。空心点表示本月未结束。" />
      </h2>
      {!masked && <button type="button" className="min-h-9 text-sm font-medium hover:underline" onClick={onTable}>逐月数据 →</button>}
    </div>
    {masked ? <p>••••</p> : <>
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
        <span className="text-muted-foreground">{period.annual ? period.year + ' 年' : '近 12 个月'} · {currency}</span>
        <div className="flex">
          {lines.map(({ key, color, name }) => <button type="button" key={key} aria-pressed={visible[key]}
            disabled={visible[key] && count === 1}
            className="inline-flex min-h-9 items-center gap-1 px-1.5 aria-[pressed=false]:text-muted-foreground md:px-2"
            onClick={() => setVisible(old => ({ ...old, [key]: !old[key] }))}>
            <span className="size-2.5 rounded-full border-2" style={{ borderColor: color, backgroundColor: visible[key] ? color : undefined }} />
            {name}
          </button>)}
        </div>
      </div>
      <div className="h-44 md:h-52">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={months} margin={{ top: 10, right: 12, left: 0, bottom: 2 }}>
            <defs>
              {lines.slice(0, 2).map(({ key, color }) => <linearGradient key={key} id={id + key} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.16} />
                <stop offset="100%" stopColor={color} stopOpacity={0.01} />
              </linearGradient>)}
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 4" opacity={0.3} />
            <XAxis dataKey="bucket" height={24} tickLine={false} fontSize={11} minTickGap={10}
              tickFormatter={value => period.annual ? Number(value.slice(-2)) + '月' : value.slice(2)} />
            <YAxis width={46} fontSize={11} tickFormatter={value => compact.format(value)} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={{ background: 'hsl(var(--card))', fontSize: 12, borderRadius: 8 }}
              labelFormatter={label => label === current ? label + ' · 未结束' : String(label)}
              formatter={value => financeMoney(Number(value), currency)} />
            {lines.map(({ key, color, name }) => !visible[key] ? null : key === 'net'
              ? <Line key={key} dataKey={key} name={name} type="monotone" stroke={color} strokeDasharray="5 4"
                  strokeWidth={2} activeDot={false} dot={dot(color, name)} isAnimationActive={false} />
              : <Area key={key} dataKey={key} name={name} type="monotone" stroke={color} strokeWidth={2.5}
                  baseValue={0} fill={'url(#' + id + key + ')'} fillOpacity={1} activeDot={false}
                  dot={dot(color, name)} isAnimationActive={false} />)}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </>}
  </Card>
}
