import { SeanReimbursementsPanel } from '@beecount/web-features'
import { useAuth } from '../../context/AuthContext'
import { useLedgers } from '../../context/LedgersContext'
import { SeanReportScope, reportScopeText } from './sean_shared/SeanReportScope'
import { useSeanReportData } from './sean_shared/useSeanReportData'

export function SeanReimbursementsPage() {
  const { token } = useAuth()
  const { activeLedgerId, currency } = useLedgers()
  const report = useSeanReportData({ token, ledgerId: activeLedgerId, currency, originalCurrency: true, range: () => ({}) })
  if (!activeLedgerId) return <p>请选择账本。</p>
  return <div className="mx-auto max-w-[1440px]"><SeanReportScope progress={report.progress} metadata={report.metadata} />{report.error ? <p className="text-destructive">交易读取失败，请刷新重试。</p> : null}<SeanReimbursementsPanel scopeText={reportScopeText(report.metadata)} key={report.scopeKey} token={token} ledgerId={activeLedgerId} currency={currency} transactions={report.transactions} loading={report.loading} /></div>
}
