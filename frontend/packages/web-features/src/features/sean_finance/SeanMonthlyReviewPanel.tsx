import type { SheetComparison } from '../sean_balance-sheets/history'
import { RecordIcon } from '../sean_shared/RecordIcon'
import { DashboardHelp } from '../sean_dashboard/Help'
import { useMemo, useState } from 'react'
import type { ReadBudget, ReadBudgetUsage, SeanReimbursementClaim, WorkspaceTransaction } from '@beecount/api-client'
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@beecount/ui'
import { detectTransactionAnomalies } from '../sean_anomaly-detection/detectTransactionAnomalies'
import { localReportDay } from '../sean_shared/reportData'
import { MonthSwitcher } from '../sean_time/MonthSwitcher'
import { SeanAssetAudit } from './SeanAssetAudit'
import { financeMoney as money, monthKey } from './format'
import { analyzeMonthlyReview } from './monthlyReview'

type Props = { scopeText?: string; token: string; month: string; onMonthChange: (month: string) => void; currency: string;
  transactions: WorkspaceTransaction[]; budgets: ReadBudget[]; usage: ReadBudgetUsage | null;
  trace: SheetComparison | null; claims: SeanReimbursementClaim[] | null; flowReady?: boolean; loading: boolean; error: boolean; onRefresh: () => void }

export function SeanMonthlyReviewPanel(props: Props) {
  const { month, currency, transactions, budgets, usage, trace, claims } = props
  const report = useMemo(() => analyzeMonthlyReview(transactions, month), [transactions, month])
  const anomalies = useMemo(() => detectTransactionAnomalies(transactions, currency).filter(a => localReportDay(a.transaction.happened_at).slice(0, 7) === month), [transactions, currency, month])
  const overspent = usage?.items.map(item => ({ budget: budgets.find(b => b.id === item.budget_id), used: item.used })).filter(row => row.budget?.enabled && row.used > row.budget.amount) || []
  const [selection, select] = useState<{ category: string } | { ledger: string; id: string } | null>(null)
  const category = selection && 'category' in selection ? report.categories.find(row => row.id === selection.category) : null
  const anomaly = selection && 'ledger' in selection ? anomalies.find(a =>
    a.transaction.ledger_id === selection.ledger && a.transaction.id === selection.id) : null
  const detail = category ? {
    title: category.name + ' · ' + month,
    rows: report.current.filter(tx => tx.tx_type === 'expense' && (tx.category_id || tx.category_name || '未分类') === category.id),
  } : anomaly ? { title: anomaly.title, rows: [anomaly.transaction, ...anomaly.related] } : null
  const [audit, setAudit] = useState(false)
  const pending = new Map<string, number>()
  for (const claim of claims || []) if (!claim.review_required) pending.set(claim.currency, (pending.get(claim.currency) || 0) + claim.remaining)
  return <div className="space-y-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-1"><h1 className="text-2xl font-bold">月度复盘</h1>{props.scopeText && <DashboardHelp title="分析范围" text={props.scopeText}/>}</div><p className="mt-1 text-sm text-muted-foreground">收支、预算和消费按当前账本；净资产变化比较相邻月报，本月取实时余额。{month === monthKey() ? '本月未结束，金额截至目前。' : ''}</p></div><div className="flex flex-wrap items-center gap-2 max-sm:[&_input]:w-28 max-sm:[&_input]:px-0 max-sm:[&_input]:text-xs max-sm:[&>button]:px-2"><MonthSwitcher value={month} max={monthKey()} onChange={props.onMonthChange} /><Button variant="outline" disabled={props.loading} onClick={props.onRefresh}>刷新数据</Button></div></div>
    {props.loading ? <p className="text-sm text-muted-foreground">正在整理复盘数据…</p> : null}{props.error ? <p role="alert" className="text-destructive">部分数据读取失败；缺失项目不视为零，请刷新重试。</p> : null}
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[['本月收入', report.income, 'text-income'], ['本月支出', report.expense, 'text-expense'], ['本月结余', report.balance, report.balance >= 0 ? 'text-income' : 'text-expense']].map(([label, value, color]) => <Card key={label}><CardContent className="p-3 sm:p-4"><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-2 break-all tabular-nums text-sm font-semibold sm:text-xl ${color}`}>{props.flowReady === false ? '—' : money(Number(value), currency)}</p></CardContent></Card>)}<Card><CardContent className="p-3 sm:p-4"><p className="text-xs text-muted-foreground">个人净资产变化</p><button className="mt-2 tabular-nums text-sm font-semibold sm:text-xl text-primary underline-offset-4 hover:underline" onClick={() => setAudit(true)}>{trace?.change != null && trace.closing ? money(trace.change, trace.closing.currency) : trace ? '需核对相邻月报' : '—'}</button></CardContent></Card></div>
    <div className="grid gap-5 xl:grid-cols-2">{props.flowReady !== false && <Card><CardHeader><CardTitle>消费变化</CardTitle><CardDescription>相对 {report.previousKey} 全月支出；本月未结束时不代表整月节省。按交易直接引用的分类比较。</CardDescription></CardHeader><CardContent><p className="mb-3 text-sm">支出变化 <span className={report.expenseChange > 0 ? 'text-expense' : 'text-income'}>{report.expenseChange > 0 ? '+' : ''}{money(report.expenseChange, currency)}</span></p>{report.categories.slice(0, 5).map(row => <button key={row.id} className="flex w-full justify-between gap-3 border-b py-3 text-left text-sm" onClick={() => select({ category: row.id })}><span><RecordIcon kind="category" />{row.name}<small className="block text-muted-foreground">本月 {money(row.amount, currency)} · 上月 {money(row.previous, currency)}</small></span><span className={row.change > 0 ? 'text-expense' : 'text-income'}>{row.change > 0 ? '+' : ''}{money(row.change, currency)}</span></button>)}{!report.categories.length ? <p className="text-sm text-muted-foreground">本月没有计入统计的支出。</p> : null}</CardContent></Card>}
      <Card><CardHeader><CardTitle>预算超支</CardTitle><CardDescription>直接使用官方当前周期已用金额；不扣减报销，不重算官方预算。</CardDescription></CardHeader><CardContent>{month !== monthKey() ? <p className="text-sm text-muted-foreground">官方接口只提供当前周期用量，历史月份暂不展示预算判断。</p> : usage ? overspent.length ? overspent.map(row => <div key={row.budget!.id} className="flex justify-between gap-3 border-b py-3 text-sm"><span><RecordIcon kind="plan" />{row.budget!.type === 'total' ? '总预算' : row.budget!.category_name}<small className="block text-muted-foreground">{row.budget!.period} · 已用 {money(row.used, currency)} / {money(row.budget!.amount, currency)}</small></span><span className="text-expense">超出 {money(row.used - row.budget!.amount, currency)}</span></div>) : <p className="text-sm text-muted-foreground">当前已启用预算没有超支。</p> : <p className="text-sm text-muted-foreground">预算用量尚未取得。</p>}</CardContent></Card>
      <Card><CardHeader><CardTitle>报销待收</CardTitle><CardDescription>当前账本累计待收；只统计明确登记并且关联仍有效的项目。</CardDescription></CardHeader><CardContent>{claims ? <>{[...pending].map(([cur, value]) => <p key={cur} className="mb-2 font-mono">{money(value, cur)}</p>)}<p className="text-sm text-muted-foreground">待收 {claims.filter(c => !c.review_required && c.remaining > 0).length} 项 · 需重新核对 {claims.filter(c => c.review_required).length} 项</p></> : <p className="text-sm text-muted-foreground">待收清单尚未取得。</p>}</CardContent></Card>
      {props.flowReady !== false && <Card><CardHeader><CardTitle>待核查异常 · {anomalies.length} 项</CardTitle><CardDescription>基于读取范围内历史进行比较；只是核查线索，不自动认定错误。</CardDescription></CardHeader><CardContent>{anomalies.slice(0, 10).map(a => <button key={a.id} className="w-full border-b py-3 text-left text-sm" onClick={() => select({ ledger: a.transaction.ledger_id, id: a.transaction.id })}>{a.title}<small className="mt-1 block text-muted-foreground">{a.reason}</small></button>)}{anomalies.length > 10 ? <p className="mt-2 text-xs text-muted-foreground">仅列出前 10 项，完整结果可在异常交易检测查看。</p> : null}{!anomalies.length ? <p className="text-sm text-muted-foreground">读取的数据中未发现符合现有规则的异常。</p> : null}</CardContent></Card>}</div>
    <SeanAssetAudit token={props.token} month={audit ? month : null} onClose={() => setAudit(false)} />
    <Dialog open={Boolean(detail)} onOpenChange={open => { if (!open) select(null) }}><DialogContent className="max-h-[80vh] overflow-y-auto"><DialogHeader><DialogTitle>{detail?.title}</DialogTitle><DialogDescription>当前读取范围内的关联交易。</DialogDescription></DialogHeader>{detail?.rows.map((tx, i) => <div className="flex justify-between gap-3 border-b py-2 text-sm" key={`${tx.id}:${i}`}><span><RecordIcon kind={tx.tx_type} />{tx.note || tx.category_name || '未命名交易'}<small className="block text-muted-foreground">{localReportDay(tx.happened_at)}</small></span><span className={tx.tx_type === 'income' ? 'text-income' : 'text-expense'}>{money(Number(tx.native_amount ?? tx.amount), currency)}</span></div>)}</DialogContent></Dialog>
  </div>
}
