import { useEffect, useState } from 'react'
import { fetchReadBudgetUsage, fetchSeanAssetTrace, fetchSeanClaims, type ReadBudgetUsage, type SeanAssetTrace, type SeanReimbursementClaim } from '@beecount/api-client'
import { SeanMonthlyReviewPanel } from '@beecount/web-features'
import { useSyncRefresh } from '../../context/SyncSocketContext'
import { useAuth } from '../../context/AuthContext'
import { useLedgers } from '../../context/LedgersContext'
import { SeanReportScope, reportScopeText } from './sean_shared/SeanReportScope'
import { useSeanReportData } from './sean_shared/useSeanReportData'

const monthKey = () => new Date().toLocaleDateString('sv-SE').slice(0, 7)
export function SeanMonthlyReviewPage() {
  const { token } = useAuth()
  const { activeLedgerId, currency } = useLedgers()
  const [month, setMonth] = useState(monthKey)
  const [refresh, setRefresh] = useState(0)
  useSyncRefresh(() => setRefresh(v => v + 1))
  const [extra, setExtra] = useState<{ key: string; trace: SeanAssetTrace | null; claims: SeanReimbursementClaim[] | null; usage: ReadBudgetUsage | null; error: boolean } | null>(null)
  const key = JSON.stringify([token, activeLedgerId, month, refresh])
  const report = useSeanReportData({ token, ledgerId: activeLedgerId, currency, budgets: true, periodKey: month, range: () => { const [y, m] = month.split('-').map(Number); return { dateFrom: new Date(y, m - 13, 1).toISOString(), dateTo: new Date(y, m, 1).toISOString() } } })
  useEffect(() => { let live = true; setExtra(null); if (activeLedgerId) Promise.allSettled([fetchSeanAssetTrace(token, month), fetchSeanClaims(token, activeLedgerId), month === monthKey() ? fetchReadBudgetUsage(token, activeLedgerId) : Promise.resolve(null)]).then(([trace, claims, usage]) => { if (live) setExtra({ key, trace: trace.status === 'fulfilled' ? trace.value : null, claims: claims.status === 'fulfilled' ? claims.value : null, usage: usage.status === 'fulfilled' ? usage.value : null, error: [trace, claims, usage].some(x => x.status === 'rejected') }) }); return () => { live = false } }, [token, activeLedgerId, month, key])
  if (!activeLedgerId) return <p>请选择账本。</p>
  const current = extra?.key === key ? extra : null
  return <div className="mx-auto max-w-[1440px]"><SeanReportScope progress={report.progress} metadata={report.metadata} /><SeanMonthlyReviewPanel scopeText={reportScopeText(report.metadata)} key={`${report.scopeKey}:${month}`} token={token} month={month} onMonthChange={value => { if (/^\d{4}-\d{2}$/.test(value) && value <= monthKey()) setMonth(value) }} currency={currency} transactions={report.transactions} budgets={report.budgets} usage={current?.usage || null} trace={current?.trace || null} claims={current?.claims || null} loading={report.loading || !current} error={report.error || Boolean(current?.error)} onRefresh={() => { void report.load(); setRefresh(v => v + 1) }} /></div>
}
