import { useEffect, useState } from 'react'
import { SeanCashflowCalendarPanel, readLoanReminders, type LoanReminders } from '@beecount/web-features'
import { useAvailableFunds } from './sean_shared/availableFunds'
import { useSeanReportData } from './sean_shared/useSeanReportData'
import { SeanReportScope, reportScopeText } from './sean_shared/SeanReportScope'

import { useAuth } from '../../context/AuthContext'
import { useLedgers } from '../../context/LedgersContext'

export function SeanCashflowCalendarPage() {
  const { token } = useAuth()
  const { activeLedgerId, currency } = useLedgers()
  const { transactions, accounts, loading, error, load, started, metadata, scopeKey, progress } = useSeanReportData({ token, ledgerId: activeLedgerId, currency, range: () => { const from = new Date(); from.setMonth(from.getMonth() - 12); return { dateFrom: from.toISOString() } }, accounts: true, originalCurrency: true })
  const funds = useAvailableFunds(token, accounts)
  const [schedule, setSchedule] = useState<{ token: string; started?: Date; accounts: typeof accounts; items: LoanReminders | null }>()
  useEffect(() => {
    if (loading || error || !accounts.length) return
    let active = true
    void readLoanReminders(token, accounts, new Date(), () => active)
      .catch(() => null).then(items => { if (active) setSchedule({ token, started, accounts, items }) })
    return () => { active = false }
  }, [token, started, accounts, loading, error])
  const loans = schedule?.token === token && schedule.started === started && schedule.accounts === accounts ? schedule.items : undefined
  if (!loading && !error && accounts.length && !loans) return <div className="py-10 text-sm">
    {loans === null ? <>贷款计划读取失败。<button onClick={() => void load()}>重新加载</button></> : '正在核对贷款计划…'}
  </div>
  if (!activeLedgerId) return <div className="mx-auto max-w-[1440px] py-10 text-sm text-muted-foreground">请选择账本后查看此功能。</div>
  if (!error && !loading && !funds) return <div className="mx-auto max-w-[1440px] py-10 text-sm">
    {funds === null ? <>无法确认可用余额，请核对定期存款。<button onClick={() => void load()}>重新加载</button></> : '正在核对定期存款…'}
  </div>
  return <div className="mx-auto max-w-[1440px]"><SeanReportScope progress={progress} metadata={metadata}/><SeanCashflowCalendarPanel loans={loans ?? undefined} scopeText={reportScopeText(metadata)} key={scopeKey} transactions={transactions} accounts={loading || error ? [] : funds ?? []} currency={currency} loading={loading} error={error} onRefresh={() => void load()} /></div>
}
