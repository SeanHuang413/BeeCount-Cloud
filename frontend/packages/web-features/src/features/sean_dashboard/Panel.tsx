import { DashboardHelp } from './Help'
import { useMemo, useState, type ReactNode } from 'react'
import { Card, Dialog, DialogContent, DialogDescription, DialogTitle } from '@beecount/ui'
import type { NetWorthHistorySeriesItem as Point, WorkspaceTransaction as Tx } from '@beecount/api-client'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { financeMoney } from '../sean_finance/format'
import { localReportDay } from '../sean_shared/reportData'
import { analyzePeriod, type Period } from './period'

export const dashboardModules = ['近期资金提醒','净资产趋势','收支趋势','支出分类','收入分类','信用卡','定期存款','投资','预算','年度回顾']
type Extras = {
  base: string; point?: Point | null; series: Point[]; liquid?: number | null; warnings: string[]
  reminders: string[]; cards: string[][]; terms: string[][] | null; positions?: string[][]
  budgetLines?: string[][]; asOf?: string
}
type Props = { p: Period; transactions: Tx[]; truncated: boolean; currency: string; extra: Extras
  hidden: string[]; masked: boolean; aligned: boolean }

export function DashboardPanel({ p, transactions, truncated, currency, extra: x, hidden, masked, aligned }: Props) {
  const a = useMemo(() => analyzePeriod(transactions, p, truncated), [transactions, p, truncated])
  const [detail, open] = useState<{ title: string; lines: string[] } | null>(null)
  const [limit, more] = useState(60)
  const money = (v?: number | null, c = currency) => masked ? '••••' : v == null ? '—' : financeMoney(v, c)
  const percent = (v?: number | null) => masked ? '••••' : v == null ? '—' : v.toFixed(2) + '%'
  const point = x.point
  const prior = x.series.find(i => i.bucket === p.priorBucket)
  const comparison = (p.annual ? '较上年' : '较上月') + (p.current && aligned ? '同期' : '全期')
  const diff = (value?: number, old?: number, c = currency, label = comparison) =>
    value == null || old == null || masked ? '' : label + ' ' + (value > old ? '+' : '') + money(value - old, c)
  const assetDiff = (v?: number, old?: number) => diff(v, old, x.base, p.annual ? '较上年末' : '较上月末')
  const txLine = (t: Tx) => [localReportDay(t.happened_at), t.category_name || '未分类', t.account_name,
    t.note, (t.tx_type === 'income' ? '+' : '−') + money(t.native_amount ?? t.amount)].filter(Boolean).join(' · ')
  function show(title: string, lines: string[]) { more(60); open({ title, lines }) }
  function metric(title: string, amount: string, hint: string, rows?: Tx[], color = '') {
    if (['储蓄率', '负债率', '流动净资金'].includes(title)) {
      return <div className="min-w-0 rounded-xl border bg-card p-3 sm:p-5">
        <div className="flex items-center text-sm text-muted-foreground">{title}<DashboardHelp title={title} text={hint} /></div>
        <strong className="block break-words text-lg tabular-nums lg:text-2xl">{amount}</strong>
      </div>
    }
    return <button disabled={!rows?.length || masked} onClick={() => show(title, rows!.map(txLine))}
      className="min-w-0 rounded-xl border bg-card p-3 text-left enabled:hover:bg-muted sm:p-5">
      <span className="text-sm text-muted-foreground">{title}</span>
      <strong className={'my-1 block break-words text-lg tabular-nums lg:text-2xl ' + color}>{amount}</strong>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </button>
  }
  function section(name: string, body: ReactNode, subtitle = '', wide = false) {
    if (hidden.includes(name)) return null
    return <Card className={'min-w-0 space-y-3 p-4 sm:p-5 ' + (wide ? 'lg:col-span-2' : '')}>
      <div className="flex items-center gap-1">
        <h2 className="font-semibold">{name}</h2>
        {subtitle && <DashboardHelp title={name} text={subtitle} />}
      </div>
      {masked ? <p>••••</p> : body}
    </Card>
  }
  function list(name: string, lines?: string[] | null, subtitle = '', wide = false) {
    return section(name, !lines?.length ? <p className="text-sm text-muted-foreground">{lines ? '暂无记录' : '暂无可用数据'}</p> :
      <button className="w-full divide-y text-left text-sm hover:text-primary" onClick={() => show(name, lines)}>
        {lines.slice(0, 4).map((line, i) => <span className="block break-words py-2" key={i}>{line}</span>)}
        {lines.length > 4 && <span className="block pt-2">查看全部 {lines.length} 项 →</span>}
      </button>, subtitle, wide)
  }
  function table(name: string, headings: string[], rows: string[][] | null | undefined, help: string, select?: (i: number) => void) {
    if (hidden.includes(name)) return null
    const title = <span className="inline-flex items-center font-semibold text-foreground">
      {name}<DashboardHelp title={name} text={help} />
    </span>
    if (masked || !rows?.length) return <Card role="group" aria-label={name} className="flex min-w-0 items-center justify-between self-start px-3 py-2 text-sm">
      {title}<span className="text-xs text-muted-foreground">{masked ? '••••' : rows ? '暂无记录' : '暂无可用数据'}</span>
    </Card>
    return <Card role="group" aria-label={name} className="max-h-64 min-w-0 self-start overflow-y-auto">
      <table aria-label={name} className="w-full table-fixed text-right text-xs tabular-nums sm:text-sm">
        <thead className="sticky top-0 bg-muted text-muted-foreground"><tr>
          <th className="pl-3 text-left">{title}</th>
          {headings.map(h => <th key={h} className={'pr-2 font-medium last:pr-3 ' + (h === '笔数' ? 'w-[13%]' : h === '占比' ? 'w-[20%]' : 'w-[32%]')}>{h}</th>)}
        </tr></thead>
        <tbody className="divide-y">{rows.map((cells, i) =>
          <tr key={i} className={select ? 'cursor-pointer hover:bg-muted/50' : ''} onClick={select ? () => select(i) : undefined}>
            <th scope="row" className="py-2 pl-3 text-left font-normal [overflow-wrap:anywhere]">
              {select ? <button className="text-left hover:underline" onClick={e => { e.stopPropagation(); select(i) }}>{cells[0]}</button> : cells[0]}
            </th>
            {cells.slice(1).map((value, j) => <td key={j} className="py-2 pr-2 last:pr-3 [overflow-wrap:anywhere]">{value}</td>)}
          </tr>)}</tbody>
      </table>
    </Card>
  }
  function rank(name: string, groups: typeof a.expensesRank, total: number) {
    return table(name, ['笔数', '金额', '占比'], groups.map(g =>
      [g.label, String(g.items.length), money(g.amount), percent(total ? g.amount / total * 100 : null)]),
      '按金额排序，点击分类查看明细。', i => show(groups[i].label, groups[i].items.map(txLine)))
  }
  const trend = a.trend.map(m => ({ ...m, worth: (m.bucket === p.bucket ? point : x.series.find(i => i.bucket === m.bucket))?.net_worth }))
  const [flow, setFlow] = useState<'active' | 'all' | null>(null)
  const months = trend.filter(t => t.bucket <= p.bucket)
  const active = months.filter(t => t.income !== 0 || t.expense !== 0)
  const visible = flow === 'all' ? months : active
  const number = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  function chart(asset: boolean) {
    const name = asset ? '净资产趋势' : '收支趋势'
    const c = asset ? x.base : currency
    const axes = <>
      <CartesianGrid vertical={false} strokeDasharray="3 4" opacity={0.3} />
      <XAxis dataKey="bucket" tickFormatter={v => v.slice(2)} fontSize={11} minTickGap={12} />
      <YAxis width={55} tickFormatter={v => Intl.NumberFormat('zh-CN', { notation: 'compact' }).format(v)} fontSize={11} />
      <Tooltip contentStyle={{ background: 'var(--background)', color: 'var(--foreground)' }} formatter={v => money(Number(v), c)} />
    </>
    return section(name, <>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {p.annual ? p.year + ' 年' : '近 12 个月'} · {c}
        {!asset && <><span><span className="text-[#0d9488]">●</span> 收入</span><span><span className="text-[#e58052]">●</span> 支出</span></>}
      </div>
      <div className="h-52"><ResponsiveContainer width="100%" height="100%">
        {asset ? <LineChart data={trend}>{axes}<Line dataKey="worth" name="净资产" stroke="#0d9488" strokeWidth={2.5} /></LineChart> :
          <BarChart data={trend}>{axes}<Bar dataKey="income" name="收入" fill="#0d9488" radius={3} /><Bar dataKey="expense" name="支出" fill="#e58052" radius={3} /></BarChart>}
      </ResponsiveContainer></div>
      <button className="text-sm text-primary" onClick={() => {
        if (asset) show(name, months.map(t => t.bucket + ' · ' + money(t.worth, c)))
        else setFlow('active')
      }}>逐月数据 →</button>
    </>, asset ? '按月末余额推算，缺少历史值时留空。' : '按当前账本统计，不含转账。')
  }
  const debt = point ? Math.abs(point.liabilities) : undefined
  const prefix = p.annual ? '年度' : '月度'
  return <div className="space-y-4">
    {x.warnings.length > 0 && <p className="text-sm text-expense">{x.warnings.join(' · ')}</p>}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {metric('净资产', money(point?.net_worth, x.base), assetDiff(point?.net_worth, prior?.net_worth), undefined, 'text-primary')}
      {metric('总资产', money(point?.assets, x.base), assetDiff(point?.assets, prior?.assets))}
      {metric('总负债', money(debt, x.base), assetDiff(debt, prior && Math.abs(prior.liabilities)))}
      {metric(prefix + '收入', money(a.income), diff(a.income, a.before?.income), a.incomes, 'text-income')}
      {metric(prefix + '支出', money(a.expense), diff(a.expense, a.before?.expense), a.expenses, 'text-expense')}
      {metric(prefix + '结余', money(a.net), diff(a.net, a.before?.net), a.rows)}
      {metric('储蓄率', percent(a.rate), '结余 / 收入')}
      {metric('负债率', percent(point?.assets ? debt! * 100 / point.assets : null), '负债 / 资产')}
      {metric('流动净资金', money(x.liquid, x.base), p.current ? '流动资金扣除信用卡净欠款' : '无历史流动资金快照')}
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      {p.current && list('近期资金提醒', x.reminders, '今天至未来 30 天 · 信用卡账单、定期到期及下次周期支出计划，实际还款请核对银行记录', true)}
      {p.annual && !truncated && a.elapsed > 0 && section('年度回顾', <>
        <table aria-label="年度收支回顾" className="w-full table-fixed text-right text-xs tabular-nums sm:text-sm">
          <thead className="text-muted-foreground"><tr>
            <th className="w-[16%] pb-2 text-left font-medium">项目</th>
            <th className="pb-2 font-medium">月均</th>
            <th className="pb-2 font-medium">单月最高</th>
            <th className="w-[16%] pb-2 font-medium">月份</th>
          </tr></thead>
          <tbody className="divide-y border-y">
            {([
              ['收入', 'income', a.maxIncome],
              ['支出', 'expense', a.maxExpense],
              ['结余', 'net', a.maxNet],
            ] as const).map(([name, key, peak]) => (
              <tr key={key} className="[overflow-wrap:anywhere]">
                <th scope="row" className="py-2 text-left font-medium">{name}</th>
                <td className="pl-1">{money(a[key] / a.elapsed)}</td>
                <td className="pl-1">{money(peak[key])}</td>
                <td className="text-muted-foreground">{Number(peak.bucket.slice(-2))} 月</td>
              </tr>
            ))}
          </tbody>
        </table>
        {a.largest ? <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
          onClick={() => show('最大单笔支出', [txLine(a.largest)])}>
          <span>最大单笔支出 <span className="ml-1 text-muted-foreground">{localReportDay(a.largest.happened_at).slice(5)}</span></span>
          <span className="font-medium tabular-nums hover:underline">{money(a.largest.native_amount ?? a.largest.amount)} <span aria-hidden="true">›</span></span>
        </button> : <p className="text-sm text-muted-foreground">暂无支出</p>}
      </>, '月均按已进入的 ' + a.elapsed + ' 个自然月计算，含零交易月份。单月最高为月合计的最大值，金额相同时显示最早月份。', true)}
      {chart(true)}{chart(false)}
      {rank('支出分类', a.expensesRank, a.expense)}
      {rank('收入分类', a.incomesRank, a.income)}
      {table('信用卡', ['本期账单', '还款日'], p.current ? x.cards : null, p.current ? '账单金额可能未扣除出账后的还款' : '无历史账单快照')}
      {table('定期存款', ['本金', '到期日'], x.terms, '按起存和结束日期还原持有本金')}
      {table('投资', ['市值', '总收益'], x.positions, (p.current ? '当前持仓' : '所选期末月份最后快照') + (x.asOf ? ' · ' + x.asOf : ''))}
      {table('预算', ['已用', '额度'], p.current ? x.budgetLines : null, p.current ? '各预算当前周期已用 / 额度' : '不展示当前周期额度')}
    </div>
    {!masked && flow && <Dialog open onOpenChange={v => !v && setFlow(null)}>
      <DialogContent className="min-w-0 gap-3 p-4 sm:max-w-xl">
        <DialogTitle>收支趋势</DialogTitle>
        <DialogDescription>{p.annual ? p.year + ' 年' : months[0]?.bucket + ' 至 ' + p.bucket} · {currency}</DialogDescription>
        <div className="max-h-[60vh] overflow-y-auto">
          {visible.length ? <table aria-label="逐月收支" className="w-full table-fixed text-right text-xs tabular-nums sm:text-sm">
            <thead className="sticky top-0 bg-background text-muted-foreground"><tr>
              <th className="w-[16%] py-2 text-left font-medium">月份</th>
              {['收入', '支出', '结余'].map(h => <th className="font-medium" key={h}>{h}</th>)}
            </tr></thead>
            <tbody className="divide-y border-t">{visible.map(m => <tr key={m.bucket}>
              <th scope="row" className="py-2 text-left font-normal">{p.annual ? Number(m.bucket.slice(-2)) + '月' : m.bucket.slice(2)}</th>
              {(['income', 'expense', 'net'] as const).map(k =>
                <td key={k} className="pl-1 [overflow-wrap:anywhere]">{m[k] == null ? '—' : number.format(m[k])}</td>)}
            </tr>)}</tbody>
          </table> : <p className="text-sm text-muted-foreground">暂无收支</p>}
        </div>
        {active.length < months.length && <button className="justify-self-start text-sm text-muted-foreground hover:underline"
          onClick={() => setFlow(flow === 'all' ? 'active' : 'all')}>
          {flow === 'all' ? '隐藏零收支月份' : '显示全部 ' + months.length + ' 个月'}
        </button>}
      </DialogContent>
    </Dialog>}
    {!masked && detail && <Dialog open onOpenChange={v => !v && open(null)}><DialogContent>
      <DialogTitle>{detail.title}</DialogTitle><DialogDescription>共 {detail.lines.length} 项</DialogDescription>
      <div className="max-h-[60vh] divide-y overflow-y-auto text-sm">
        {detail.lines.slice(0, limit).map((line, i) => <p className="whitespace-pre-line break-words py-3" key={i}>{line}</p>)}
        {limit < detail.lines.length && <button className="py-3 text-primary" onClick={() => more(limit + 60)}>加载更多</button>}
      </div>
    </DialogContent></Dialog>}
  </div>
}
