import { useEffect, useState } from 'react'
import { fetchReadBudgetUsage, fetchSeanClaims, type ReadBudgetUsage, type SeanReimbursementClaim } from '@beecount/api-client'
import { SeanMonthlyReviewPanel, fetchSheetComparison, type SheetComparison } from '@beecount/web-features'
import { useSeanRefresh } from '@beecount/web-features'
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
  useSeanRefresh(() => setRefresh(v => v + 1))
  const [extra, setExtra] = useState<{ key: string; trace: SheetComparison | null; claims: SeanReimbursementClaim[] | null; usage: ReadBudgetUsage | null; error: boolean; pending: number } | null>(null)
  const key = JSON.stringify([token, activeLedgerId, month, refresh])
  const report = useSeanReportData({ token, ledgerId: activeLedgerId, currency, independentFlow: true, budgets: true, periodKey: month, range: () => { const [y, m] = month.split('-').map(Number); return { dateFrom: new Date(y, m - 13, 1).toISOString(), dateTo: new Date(y, m, 1).toISOString() } } })
  useEffect(() => {
    if (!activeLedgerId) return
    let live = true
    setExtra({ key, trace: null, claims: null, usage: null, error: false, pending: 3 })
    function publish(patch: Partial<NonNullable<typeof extra>>) {
      if (live) setExtra(old => old?.key === key ? { ...old, ...patch, pending: old.pending - 1 } : old)
    }
    const failed = () => publish({ error: true })
    void fetchSheetComparison(token, month).then(trace => publish({ trace }), failed)
    void fetchSeanClaims(token, activeLedgerId).then(claims => publish({ claims }), failed)
    if (month === monthKey()) void fetchReadBudgetUsage(token, activeLedgerId).then(usage => publish({ usage }), failed)
    else publish({})
    return () => { live = false }
  }, [token, activeLedgerId, month, key])
  if (!activeLedgerId) return <p>请选择账本。</p>
  const current = extra?.key === key ? extra : null
  return <div className="mx-auto max-w-[1440px]"><SeanReportScope progress={report.progress} metadata={report.metadata} /><SeanMonthlyReviewPanel scopeText={reportScopeText(report.metadata)} key={`${report.scopeKey}:${month}`} token={token} month={month} onMonthChange={value => { if (/^\d{4}-\d{2}$/.test(value) && value <= monthKey()) setMonth(value) }} currency={currency} transactions={report.transactions} budgets={report.budgets} usage={report.metadata && !report.loading && !report.error ? current?.usage ?? null : null} flowReady={!!report.metadata} trace={current?.trace || null} claims={current?.claims || null} loading={report.loading || !current || current.pending > 0} error={report.error || Boolean(current?.error)} onRefresh={() => { void report.load(); setRefresh(v => v + 1) }} /></div>
}
