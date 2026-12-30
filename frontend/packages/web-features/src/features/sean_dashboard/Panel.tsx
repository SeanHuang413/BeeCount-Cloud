import { RepaymentSummary, type Repayment } from './RepaymentSummary'
import { RecordIcon } from '../sean_shared/RecordIcon'
import { useSeanRefresh } from '../../lib/useSeanRefresh'
import { FlowTrend } from './FlowTrend'
import { CategoryTrend } from './CategoryTrend'
import { MonthlySummary, MonthlyBudgets, type MonthlyData } from './MonthlyOverview'
import { benefitSummary } from '../sean_benefits/summary'
import { DashboardHelp } from './Help'
import { useMemo, useState, type ReactNode } from 'react'
import { Card, Dialog, DialogContent, DialogDescription, DialogTitle } from '@beecount/ui'
import type { NetWorthHistorySeriesItem as Point, WorkspaceTransaction as Tx } from '@beecount/api-client'
import { SeanAssetTrendsPanel } from '../sean_asset-trends'
import { financeMoney } from '../sean_finance/format'
import { localReportDay } from '../sean_shared/reportData'
import { analyzePeriod, type Period } from './period'

export type DashboardExtras = MonthlyData & {
  benefits?: ReturnType<typeof benefitSummary>
  assetSource?: string; pending: string[]; assetsReady?: boolean
  base: string; point?: Point | null; series: Point[]; liquid?: number | null; warnings: string[]
  reminders: string[]
  repayments?: Repayment[]
  incompleteRepayments?: boolean
}
type Props = { assetToken?: string; overview?: boolean; p: Period; transactions: Tx[]; truncated: boolean; currency: string; extra?: DashboardExtras; flowReady?: boolean; flowError?: boolean; onBenefits?: () => void
  hidden: string[]; masked: boolean; aligned: boolean }

export function DashboardPanel({ assetToken, overview = false, p, transactions, truncated, currency, extra, flowReady = true, flowError = false, onBenefits, hidden, masked, aligned }: Props) {
  const a = useMemo(() => analyzePeriod(transactions, p, truncated), [transactions, p, truncated])
  const [detail, open] = useState<{ title: string; lines: React.ReactNode[]; summary?: string } | null>(null)
  const [limit, more] = useState(60)
  useSeanRefresh(() => open(null))
  const money = (v?: number | null, c = currency) => masked ? '••••' : v == null ? '—' : financeMoney(v, c)
  const percent = (v?: number | null) => masked ? '••••' : v == null ? '—' : v.toFixed(2) + '%'
  const x: DashboardExtras = extra ?? { pending: [], base: currency, series: [], warnings: [], reminders: [] }
  function waiting(name: string) {
    return !extra || extra.pending.includes(name)
  }
  function placeholder(name: string) {
    if (hidden.includes(name)) return null
    return <div role="status" className="flex min-h-14 items-center gap-2 rounded-xl border bg-card px-4 text-sm text-muted-foreground">
      <span aria-hidden="true" className="size-3 rounded-full bg-primary/50 motion-safe:animate-pulse" />
      正在读取{name}…
    </div>
  }
  const point = x.point
  const prior = x.series.find(i => i.bucket === p.priorBucket)
  const comparison = (p.annual ? '较上年' : '较上月') + (p.current && aligned ? '同期' : '全期')
  const diff = (value?: number, old?: number, c = currency, label = comparison) =>
    value == null || old == null || masked ? '' : label + ' ' + (value > old ? '+' : '') + money(value - old, c)
  const assetDiff = (v?: number, old?: number) => diff(v, old, x.base, p.annual ? '较上年末' : '较上月末')
  const txLine = (t: Tx) => <><RecordIcon kind={t.tx_type} />{[localReportDay(t.happened_at), t.category_name || '未分类', t.account_name,
    t.note, (t.tx_type === 'income' ? '+' : '−') + money(t.native_amount ?? t.amount)].filter(Boolean).join(' · ')}</>
  function show(title: string, lines: React.ReactNode[], summary?: string) { more(60); open({ title, lines, summary }) }
  function metric(title: string, amount: string, hint: string, rows?: Tx[], color = '') {
    if (['储蓄率', '负债率', '流动净资金'].includes(title)) {
      return <div className="min-w-0 rounded-xl border bg-card p-2 sm:p-5">
        <div className="flex items-center text-sm text-muted-foreground">{title}<DashboardHelp title={title} text={hint} /></div>
        <strong className="block break-words text-sm min-[380px]:text-base sm:text-lg tabular-nums lg:text-2xl">{amount}</strong>
      </div>
    }
    return <button disabled={!rows?.length || masked} onClick={() => show(title, rows!.map(txLine))}
      className="min-w-0 rounded-xl border bg-card p-2 text-left enabled:hover:bg-muted sm:p-5">
      <span className="text-sm text-muted-foreground">{title}</span>
      <strong className={'my-1 block break-words text-sm min-[380px]:text-base sm:text-lg tabular-nums lg:text-2xl ' + color}>{amount}</strong>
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
        {lines.slice(0, 4).map((line, i) => <span className="block break-words py-2" key={i}>{typeof line === 'string' && <RecordIcon kind="account" />}{line}</span>)}
        {lines.length > 4 && <span className="block pt-2">查看全部 {lines.length} 项 →</span>}
      </button>, subtitle, wide)
  }
  const [flow, setFlow] = useState<'active' | 'all' | null>(null)
  const months = a.trend.filter(t => t.bucket <= p.bucket)
  const active = months.filter(t => t.income !== 0 || t.expense !== 0)
  const visible = flow === 'all' ? months : active
  const number = useMemo(() => new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), [])
  const debt = point ? Math.abs(point.liabilities) : undefined
  const prefix = p.annual ? '年度' : '月度'
  return <div className="space-y-4">
    {x.warnings.length > 0 && <p className="text-sm text-expense">{x.warnings.join(' · ')}</p>}
    {!overview && p.current && !hidden.includes('本月资金提醒') && !hidden.includes('本月还款提醒') &&
      (waiting('本月还款提醒') ? placeholder('本月还款提醒') : x.repayments &&
        <RepaymentSummary rows={x.repayments} incomplete={x.incompleteRepayments} today={p.lastDay} masked={masked} />)}
    {overview && <MonthlySummary current={p.current} data={x} currency={currency} hidden={hidden} masked={masked} />}
    {!overview && <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {flowReady ? <>
      {metric(prefix + '收入', money(a.income), diff(a.income, a.before?.income), a.incomes, 'text-income')}
      {metric(prefix + '支出', money(a.expense), diff(a.expense, a.before?.expense), a.expenses, 'text-expense')}
      {metric(prefix + '结余', money(a.net), diff(a.net, a.before?.net), a.rows)}
      {metric('储蓄率', percent(a.rate), '结余 / 收入')}
      </> : !flowError && placeholder('账本收支')}
      {waiting('个人资产') || (!p.current && waiting('净资产趋势')) ? placeholder('个人资产') : x.assetsReady && <>
      {metric('净资产', money(point?.net_worth, x.base), assetDiff(point?.net_worth, prior?.net_worth), undefined, 'text-primary')}
      {metric('总资产', money(point?.assets, x.base), assetDiff(point?.assets, prior?.assets))}
      {metric('总负债', money(debt, x.base), assetDiff(debt, prior && Math.abs(prior.liabilities)))}
      {metric('负债率', percent(point?.assets ? debt! * 100 / point.assets : null), '负债 / 资产')}
      {p.current && !x.assetSource && metric('流动净资金', money(x.liquid, x.base), '扣除定期本金和信用卡净欠款')}
      </>}
    </div>}
    {!overview && !masked && !waiting('净资产趋势') && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>{p.bucket} · {x.assetSource ?? (p.current ? '实时账户余额' : '月报不可用')} · {x.base}</span>
      <a className="py-1 font-medium text-foreground underline underline-offset-4" href={'/app/sean-balance-sheets?month=' + p.bucket}>核对当月资产负债表 →</a>
    </div>}
    <div className="grid gap-4 lg:grid-cols-2">
      {overview && p.current && waiting('本月资金提醒') && placeholder('本月资金提醒')}
      {overview && p.current && !waiting('本月资金提醒') && list('本月资金提醒', x.reminders, '本月 · 信用卡账单、贷款还款、定期到期及下次周期支出计划，实际还款请核对银行记录', true)}
      {!overview && <>
      {flowReady && p.annual && !truncated && a.elapsed > 0 && section('年度回顾', <>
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
      {p.current && !hidden.includes('保障与权益') && (x.benefits ?
        <Card className="min-w-0 overflow-hidden shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between gap-2 bg-muted/50 px-4 py-2 text-sm">
            <h2 className="inline-flex items-center font-semibold">保障与权益 · 当前余额
              <DashboardHelp title="保障与权益" text="当前个人账户余额，按原币分组，含隐藏账户。资产汇总遵循账户的计入设置，不重复计入，也不计入流动资金。" />
            </h2>
            {onBenefits && <button className="inline-flex min-h-8 items-center gap-1 whitespace-nowrap text-xs font-medium text-foreground hover:underline"
              onClick={onBenefits}>管理流水 <span aria-hidden="true">→</span></button>}
          </div>
          {!masked && (x.benefits.accounts.length ?
            <dl className="grid max-h-60 grid-cols-2 gap-px overflow-y-auto bg-border lg:grid-cols-4">
              {x.benefits.accounts.map(account => <div key={account.id} className="min-w-0 bg-card px-4 py-3">
                <dt className="break-words text-sm text-muted-foreground"><RecordIcon kind="account" account={account} />{account.name}</dt>
                <dd className="mt-1 break-words font-semibold tabular-nums">
                  {money(account.balance ?? account.initial_balance ?? 0, account.currency || 'CNY')}
                </dd>
              </div>)}
            </dl> : <p className="px-4 py-3 text-sm text-muted-foreground">暂无社会保障或保险账户</p>)}
          {(masked || x.benefits.totals.length > 0) && (
            <div className="flex items-baseline justify-between gap-3 border-t bg-muted/50 px-4 py-2">
              <span className="shrink-0 text-sm text-muted-foreground">合计</span>
              <div className="min-w-0 break-words text-right text-lg font-bold tabular-nums">
                {masked ? '••••' : x.benefits.totals.map(([code, cents], _, totals) =>
                  <div key={code}>
                    {totals.length > 1 && <span className="mr-2 text-xs font-normal text-muted-foreground">{code}</span>}
                    {money(cents / 100, code)}
                  </div>)}
              </div>
            </div>
          )}
        </Card> : waiting('个人资产') && placeholder('保障与权益'))}
      {extra && (waiting('净资产趋势') ? placeholder('净资产趋势') :
        <SeanAssetTrendsPanel token={assetToken} period={p} series={x.series} point={point ?? undefined}
          currency={x.base} masked={masked} />)}
      {flowReady && <FlowTrend months={a.trend} period={p} currency={currency} masked={masked}
        onTable={() => setFlow('active')}
        onMonth={m => show(m.bucket + ' 收支明细' + (p.current && m.bucket === p.bucket ? ' · 未结束' : ''),
          m.items.map(txLine), '收入 ' + money(m.income) + ' · 支出 ' + money(m.expense) + ' · 结余 ' + money(m.net))} />}
      </>}
      {overview && p.current && !hidden.includes('预算') && (waiting('预算') ? placeholder('预算') :
        <MonthlyBudgets data={x} currency={currency} hidden={hidden} masked={masked} />)}
      {!overview && flowReady && <CategoryTrend report={a} period={p} currency={currency} masked={masked}
        cutoff={truncated ? localReportDay(transactions[transactions.length - 1]?.happened_at) || p.lastDay : undefined}
        onDetails={(title, rows) => show(title, rows.map(txLine))} />}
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
      <DialogTitle>{detail.title}</DialogTitle><DialogDescription>{detail.summary && <span className="block break-words">{detail.summary}</span>}共 {detail.lines.length} 项</DialogDescription>
      <div className="max-h-[60vh] divide-y overflow-y-auto text-sm">
        {detail.lines.slice(0, limit).map((line, i) => <p className="whitespace-pre-line break-words py-3" key={i}>{typeof line === 'string' && <RecordIcon kind="account" />}{line}</p>)}
        {limit < detail.lines.length && <button className="py-3 text-primary" onClick={() => more(limit + 60)}>加载更多</button>}
      </div>
    </DialogContent></Dialog>}
  </div>
}
