import { useAvailableFunds } from './sean_shared/availableFunds'
import { useSeanReportData } from './sean_shared/useSeanReportData'
import { SeanReportScope, reportScopeText } from './sean_shared/SeanReportScope'

import { SeanCashflowCalendarPanel } from '@beecount/web-features'
import { useAuth } from '../../context/AuthContext'
import { useLedgers } from '../../context/LedgersContext'

export function SeanCashflowCalendarPage() {
  const { token } = useAuth()
  const { activeLedgerId, currency } = useLedgers()
  const { transactions, accounts, loading, error, load, metadata, scopeKey, progress } = useSeanReportData({ token, ledgerId: activeLedgerId, currency, range: () => { const from = new Date(); from.setMonth(from.getMonth() - 12); return { dateFrom: from.toISOString() } }, accounts: true, originalCurrency: true })
  const funds = useAvailableFunds(token, accounts)
  if (!activeLedgerId) return <div className="mx-auto max-w-[1440px] py-10 text-sm text-muted-foreground">请选择账本后查看此功能。</div>
  if (!error && !loading && !funds) return <div className="mx-auto max-w-[1440px] py-10 text-sm">
    {funds === null ? <>无法确认可用余额，请核对定期存款。<button onClick={() => void load()}>重新加载</button></> : '正在核对定期存款…'}
  </div>
  return <div className="mx-auto max-w-[1440px]"><SeanReportScope progress={progress} metadata={metadata}/><SeanCashflowCalendarPanel scopeText={reportScopeText(metadata)} key={scopeKey} transactions={transactions} accounts={funds ?? []} currency={currency} loading={loading} error={error} onRefresh={() => void load()} /></div>
}
