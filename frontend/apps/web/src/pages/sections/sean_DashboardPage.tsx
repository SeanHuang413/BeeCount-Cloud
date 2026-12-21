import { useEffect, useMemo, useState } from 'react'
import { DashboardHelp, DashboardPanel, dashboardPeriod, dashboardMonth, dashboardModules, MonthSwitcher } from '@beecount/web-features'
import { Button } from '@beecount/ui'
import { useAuth } from '../../context/AuthContext'
import { useLedgers } from '../../context/LedgersContext'
import { useSeanReportData } from './sean_shared/useSeanReportData'
import { SeanReportScope } from './sean_shared/SeanReportScope'
import { dashboardExtras } from './sean_shared/dashboardExtras'

export function SeanDashboardPage() {
  const { sessionUserId } = useAuth()
  return <Dashboard key={sessionUserId} storage={'sean-dashboard:' + sessionUserId} />
}

function Dashboard({ storage }: { storage: string }) {
  const { token, profileMe } = useAuth()
  const { activeLedgerId, currency, currentLedger } = useLedgers()
  const [now, refresh] = useState(() => new Date())
  const today = dashboardMonth(now)
  const [month, select] = useState(today)
  const [annual, mode] = useState(false)
  const [aligned, align] = useState(true)
  const [hidden, hide] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storage) || '[]')
      return Array.isArray(saved) ? saved : []
    } catch { return [] }
  })
  const masked = hidden.includes('金额')
  function toggle(name: string) {
    const next = hidden.includes(name) ? hidden.filter(v => v !== name) : [...hidden, name]
    hide(next)
    try { localStorage.setItem(storage, JSON.stringify(next)) } catch { /* 浏览器禁用存储时仅本次生效 */ }
  }
  const report = useSeanReportData({ token, ledgerId: activeLedgerId, currency, accounts: true,
    periodKey: [month, annual, now.valueOf()].join('/'), range: () => dashboardPeriod(month, annual, new Date(), aligned).range })
  const stamp = report.metadata?.refreshedAt ?? now
  const p = useMemo(() => dashboardPeriod(month, annual, stamp, aligned), [month, annual, stamp, aligned])
  const primary = profileMe?.primary_currency || ''
  const [result, set] = useState<{ stamp: Date; data: Awaited<ReturnType<typeof dashboardExtras>> | null }>()
  const ready = Boolean(report.metadata)
  useEffect(() => {
    if (!activeLedgerId || !ready) return
    let valid = true
    void dashboardExtras(token, activeLedgerId, currency, primary, report.accounts, dashboardPeriod(month, annual, stamp, false), () => valid)
      .then(data => { if (valid) set({ stamp, data }) }).catch(() => { if (valid) set({ stamp, data: null }) })
    return () => { valid = false }
  }, [stamp, ready, token, activeLedgerId, currency, primary, report.accounts, month, annual])
  const year = now.getFullYear()
  const pickYear = (y: number) => select(y === year ? today : y + '-12')
  if (!activeLedgerId) return <p>请选择账本后查看财务驾驶舱。</p>
  return <main className="mx-auto max-w-[1440px] space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-1">
        <h1 className="text-2xl font-semibold">财务驾驶舱</h1>
        <DashboardHelp title="统计口径" text="收支只统计当前账本，排除转账及不计统计的交易。资产覆盖全部个人账户，历史月末余额为推算值。定期和投资单独展示，不重复加总。" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => toggle('金额')}>{masked ? '显示金额' : '隐藏金额'}</Button>
        <Button variant="outline" onClick={() => refresh(new Date())}>刷新</Button>
      </div>
    </header>
    <div className="flex flex-wrap items-center gap-2">
      {[false, true].map(v => <Button key={String(v)} variant={annual === v ? 'default' : 'outline'} onClick={() => mode(v)}>{v ? '年度' : '月度'}</Button>)}
      {annual ? <div className="flex rounded-md border">
        <Button variant="ghost" aria-label="上一年" disabled={p.year <= 1000} onClick={() => pickYear(p.year - 1)}>‹</Button>
        <select aria-label="年份" className="bg-background" value={p.year} onChange={e => pickYear(Number(e.target.value))}>
          {Array.from({ length: year - Math.min(2000, p.year) + 1 }, (_, i) => <option key={i} value={year - i}>{year - i} 年</option>)}
        </select>
        <Button variant="ghost" aria-label="下一年" disabled={p.year >= year} onClick={() => pickYear(p.year + 1)}>›</Button>
      </div> : <MonthSwitcher value={month} max={today} onChange={select} />}
      <Button variant="outline" onClick={() => select(today)}>{annual ? '回到今年' : '回到本月'}</Button>
      {p.current && <label className="text-sm">截至目前 · <input type="checkbox" checked={aligned} onChange={e => align(e.target.checked)} /> 收支按上{annual ? '年' : '月'}同期比较</label>}
    </div>
    <details className="text-sm"><summary className="cursor-pointer">自定义显示模块</summary>
      <div className="flex flex-wrap gap-4 py-3">{dashboardModules.map(name => <label key={name}>
        <input type="checkbox" checked={!hidden.includes(name)} onChange={() => toggle(name)} /> {name}
      </label>)}</div>
    </details>
    <p className="text-sm text-muted-foreground">收支 · {currentLedger?.ledger_name}（{currency}）　资产 · 全部个人账户</p>
    <SeanReportScope metadata={report.metadata} />
    {report.error || (result?.stamp === stamp && !result.data) ? <p role="alert">读取失败，请刷新重试。</p> :
      !ready || result?.stamp !== stamp || !result.data ? <p role="status">正在汇总财务数据…</p> :
        <DashboardPanel key={stamp.valueOf() + String(masked)} transactions={report.transactions} p={p} currency={currency}
          extra={result.data} truncated={!!report.metadata?.truncated} hidden={hidden} masked={masked} aligned={aligned} />}
  </main>
}
