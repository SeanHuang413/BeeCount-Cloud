import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { amount } from './format'
import type { investmentChartMonths } from './history'

const series = [
  { key: 'net', name: '净投入本金', color: '#60a5fa' },
  { key: 'investment', name: '当月新增投入', color: '#c084fc' },
  { key: 'market', name: '持仓市值（快照）', color: '#2dd4bf' },
] as const

const axisAmount = (value: number) => Math.abs(value) >= 10000 ? `${Number((value / 10000).toFixed(1))}万` : value.toLocaleString('zh-CN', { maximumFractionDigits: 0 })

export function InvestmentTrendChart({ points, currency }: { points: (ReturnType<typeof investmentChartMonths>[number] & { net?: number | null; investment?: number | null })[]; currency: string }) {
  return <div className="rounded-xl border bg-muted/10 p-3 sm:p-5">
    <div className="mb-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">{series.map(item => <span key={item.key} className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-0.5 w-4 rounded-full" style={{ backgroundColor: item.color }} />{item.name}</span>)}</div>
    <div className="h-60 w-full sm:h-72" role="img" aria-label={`近 ${points.length} 个月净投入本金、当月新增投入与快照市值，包含期初本金`}>
      <ResponsiveContainer width="100%" height="100%"><LineChart accessibilityLayer data={points} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.5} strokeDasharray="3 6" />
        <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }} tickMargin={12} minTickGap={32} tickFormatter={month => String(month).slice(2).replace('-', '/')} />
        <YAxis domain={['auto', 'auto']} axisLine={false} tickLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }} width={54} tickMargin={8} tickFormatter={axisAmount} />
        <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid hsl(var(--border))', backgroundColor: 'hsl(var(--popover))', color: 'hsl(var(--popover-foreground))', fontSize: 12, boxShadow: '0 8px 24px rgb(0 0 0 / 12%)' }}
          labelStyle={{ marginBottom: 8, color: 'hsl(var(--muted-foreground))' }} cursor={{ stroke: 'hsl(var(--muted-foreground))', strokeOpacity: 0.25 }}
          formatter={((value: number, name: string) => [amount(value, currency), name]) as never} />
        {series.map(item => <Line key={item.key} type="linear" dataKey={item.key} name={item.name} stroke={item.color} strokeWidth={2.5}
          strokeDasharray={item.key === 'investment' ? '2 4' : item.key === 'market' ? '5 4' : undefined} connectNulls={false} isAnimationActive={false}
          dot={{ r: 3, strokeWidth: 2, fill: 'hsl(var(--card))' }} activeDot={{ r: 5, strokeWidth: 2, stroke: 'hsl(var(--card))' }} />)}
      </LineChart></ResponsiveContainer>
    </div>
  </div>
}
