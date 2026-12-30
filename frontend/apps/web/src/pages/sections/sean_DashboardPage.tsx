import { ReportCache } from './sean_shared/SeanReportCache'
import { clearReportReads } from '@beecount/api-client'
import { useSeanRefresh } from '@beecount/web-features'
import { Eye, EyeOff, RefreshCw } from 'lucide-react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useContext, useEffect, useMemo, useState } from 'react'
import { DashboardHelp, DashboardPanel, dashboardPeriod, dashboardMonth, MonthSwitcher } from '@beecount/web-features'
import { Button } from '@beecount/ui'
import { useAuth } from '../../context/AuthContext'
import { useLedgers } from '../../context/LedgersContext'
import { useSeanReportData } from './sean_shared/useSeanReportData'
import { SeanReportScope, reportScopeText } from './sean_shared/SeanReportScope'
import type { DashboardExtras } from '@beecount/web-features'
import { dashboardExtras } from './sean_shared/dashboardExtras'

const noHiddenModules: string[] = []

function FinanceTabs() {
  return <nav aria-label="财务视图" className="hidden rounded-xl bg-muted p-1 md:inline-flex">
    {[[ '/app/sean-dashboard', '财务驾驶舱' ], [ '/app/sean-finance-overview', '财务概览' ]].map(([to, label]) =>
      <NavLink key={to} to={to} className="rounded-lg px-4 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-sm">{label}</NavLink>)}
  </nav>
}

export function SeanFinanceOverviewPage() {
  const { sessionUserId } = useAuth()
  return <Dashboard overview key={sessionUserId} storage={'sean-dashboard:' + sessionUserId} />
}

export function SeanDashboardPage() {
  const { sessionUserId } = useAuth()
  return <Dashboard key={sessionUserId} storage={'sean-dashboard:' + sessionUserId} />
}

function Dashboard({ storage, overview = false }: { storage: string; overview?: boolean }) {
  const cache = useContext(ReportCache)
  const navigate = useNavigate()
  const { token, profileMe } = useAuth()
  const { activeLedgerId, currency, currentLedger } = useLedgers()
  const [now, refresh] = useState(() => new Date())
  useEffect(() => {
    if (!overview) return
    const check = () => {
      const date = new Date()
      if (date.toDateString() !== now.toDateString()) refresh(date)
    }
    const timer = window.setInterval(check, 30000)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [overview, now])
  const title = overview ? '财务概览' : '财务驾驶舱'
  const today = dashboardMonth(now)
  const [selectedMonth, setMonth] = useState<string | null>(overview ? null : today)
  const month = selectedMonth ?? today
  function select(value: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value) || value > today || value < '1000-01') return
    setMonth(overview && value === today ? null : value)
  }
  const [annual, mode] = useState(false)
  const [aligned, align] = useState(true)
  const [masked, setMasked] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storage) || '[]')
      return Array.isArray(saved) && saved.includes('金额')
    } catch { return false }
  })
  function toggleAmounts() {
    setMasked(!masked)
    try { localStorage.setItem(storage, JSON.stringify(masked ? [] : ['金额'])) } catch { /* 仅本次生效 */ }
  }
  useSeanRefresh(() => { if (overview) refresh(new Date()) })
  const report = useSeanReportData({ token, ledgerId: overview ? null : activeLedgerId, currency,
    periodKey: [month, annual, now.valueOf()].join('/'),
    range: () => dashboardPeriod(month, annual, new Date(), aligned).range })
  const started = overview ? now : report.started
  const stamp = started ?? now
  const p = useMemo(() => dashboardPeriod(month, annual, stamp, aligned), [month, annual, stamp, aligned])
  const primary = profileMe?.primary_currency || ''
  const request = useMemo(() => started && activeLedgerId ? {
    token, ledger: activeLedgerId, currency, primary,
    period: dashboardPeriod(month, annual, started, false),
  } : null, [token, activeLedgerId, currency, primary, month, annual, started])
  const [result, set] = useState<{ request: typeof request; data: DashboardExtras }>()
  useEffect(() => {
    if (!request) return
    let valid = true
    void dashboardExtras(request.token, request.ledger, request.currency, request.primary,
      request.period, () => valid, noHiddenModules, data => set({ request, data }), overview ? 'overview' : 'dashboard', cache)
    return () => { valid = false }
  }, [request, overview, cache])
  const extra = result?.request === request ? result : undefined
  const year = now.getFullYear()
  const pickYear = (y: number) => select(y === year ? today : y + '-12')
  if (!activeLedgerId) return <><FinanceTabs /><p>请选择账本后查看{title}。</p></>
  return <main className="mx-auto max-w-[1440px] space-y-2 md:space-y-4">
    <FinanceTabs />
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-1">
        <h1 className="text-xl font-semibold md:text-2xl">{title}</h1>
        <DashboardHelp title="统计口径" text={overview ? "预算和周期支出按当前账本统计。信用卡、贷款和定期存款按个人账户、原币分列。预算和资金提醒仅本月可用。" : "收支只统计当前账本，排除转账及不计统计的交易。历史资产取月度资产负债表，本月取实时账户余额。保障与权益仅在本月展示。" + reportScopeText(report.metadata)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="max-md:w-10 max-md:px-0" onClick={toggleAmounts} aria-label={masked ? '显示金额' : '隐藏金额'}>
          {masked ? <Eye className="size-5 md:hidden" /> : <EyeOff className="size-5 md:hidden" />}
          <span className="hidden md:inline">{masked ? '显示金额' : '隐藏金额'}</span>
        </Button>
        <Button variant="outline" className="max-md:w-10 max-md:px-0" aria-label="刷新" onClick={() => { clearReportReads(); refresh(new Date()) }}>
          <RefreshCw className="size-4 md:hidden" /><span className="hidden md:inline">刷新</span>
        </Button>
      </div>
    </header>
    <div className="space-y-1 md:space-y-3">
    {overview && <div className="flex items-center gap-2">
      <div className="min-w-0 max-md:flex-1 max-md:[&_input]:min-w-0 max-md:[&_input]:flex-1 max-md:[&_input]:px-1">
        <MonthSwitcher value={month} max={today} onChange={select} />
      </div>
      {!p.current && <Button variant="outline" className="h-10 shrink-0 px-2 text-sm" onClick={() => select(today)}>回到本月</Button>}
      <span className="hidden min-w-0 truncate text-sm text-muted-foreground md:block">{currentLedger?.ledger_name}（{currency}）</span>
    </div>}
    {!overview && <div className="flex items-center gap-2 md:flex-wrap">
      <select aria-label="统计周期" value={annual ? 'year' : 'month'} onChange={e => mode(e.target.value === 'year')}
        className="h-10 shrink-0 rounded-md border bg-muted px-2 text-sm font-medium md:hidden">
        <option value="month">月度</option><option value="year">年度</option>
      </select>
      {[false, true].map(v => <Button className="max-md:hidden" key={String(v)} variant={annual === v ? 'default' : 'outline'} onClick={() => mode(v)}>{v ? '年度' : '月度'}</Button>)}
      {annual ? <div className="flex items-center rounded-md border max-md:flex-1 max-md:justify-between">
        <Button variant="ghost" aria-label="上一年" disabled={p.year <= 1000} onClick={() => pickYear(p.year - 1)}>‹</Button>
        <select aria-label="年份" className="bg-background" value={p.year} onChange={e => pickYear(Number(e.target.value))}>
          {Array.from({ length: year - Math.min(2000, p.year) + 1 }, (_, i) => <option key={i} value={year - i}>{year - i} 年</option>)}
        </select>
        <Button variant="ghost" aria-label="下一年" disabled={p.year >= year} onClick={() => pickYear(p.year + 1)}>›</Button>
      </div> : <div className="min-w-0 max-md:flex-1 max-md:[&_input]:min-w-0 max-md:[&_input]:flex-1 max-md:[&_input]:px-1">
        <MonthSwitcher value={month} max={today} onChange={select} />
      </div>}
      <Button variant="outline" className="max-md:hidden" onClick={() => select(today)}>{annual ? '回到今年' : '回到本月'}</Button>
      {p.current && <label className="hidden text-sm md:block">截至目前 · <input type="checkbox" checked={aligned} onChange={e => align(e.target.checked)} /> 收支按上{annual ? '年' : '月'}同期比较</label>}
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm text-muted-foreground">
      {!overview && (p.current
        ? <label className="flex min-h-8 items-center gap-1.5 text-foreground md:hidden">
            <input className="size-4" type="checkbox" checked={aligned} onChange={e => align(e.target.checked)} />
            上{annual ? '年' : '月'}同期
          </label>
        : <button type="button" className="min-h-8 font-medium text-foreground underline underline-offset-4 md:hidden" onClick={() => select(today)}>
            {annual ? '回到今年' : '回到本月'}
          </button>)}
    {overview ? <p className="text-xs md:hidden">{currentLedger?.ledger_name}（{currency}）</p> :
    <p className="min-w-0 break-words max-md:text-xs"><span className="hidden md:inline">收支 · </span>{currentLedger?.ledger_name}（{currency}）· 资产<span className="hidden md:inline"> · 全部个人账户</span><span className="md:hidden">跨账本</span></p>}
    </div>
    {!overview && <SeanReportScope progress={report.progress} metadata={report.metadata} />}
    </div>
    {!overview && report.error && <p role="alert">收支读取失败，请刷新重试。其他模块仍可查看。</p>}
    <DashboardPanel assetToken={overview ? undefined : token} overview={overview} key={stamp.valueOf() + String(masked)} transactions={report.transactions} p={p} currency={currency}
      onBenefits={() => navigate('/app/sean-benefits')} extra={extra?.data} flowReady={!!report.metadata} flowError={report.error}
      truncated={!!report.metadata?.truncated} hidden={noHiddenModules} masked={masked} aligned={aligned} />
  </main>
}
