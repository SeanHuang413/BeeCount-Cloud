import { DashboardHelp } from '@beecount/web-features'
import { useEffect, useState } from 'react'
import { readBudgetAnalysis, saveBudgetAnalysis, type BudgetRecord, type BudgetEdit } from '@beecount/api-client'
import { BudgetAnalysis, budgetMonths, budgetPeriodLabel, shiftBudgetMonth, MonthSwitcher } from '@beecount/web-features'
import { Button } from '@beecount/ui'
import { useAuth } from '../../context/AuthContext'
import { useLedgers } from '../../context/LedgersContext'
import { SeanReportScope, reportScopeText } from './sean_shared/SeanReportScope'
import { useSeanReportData } from './sean_shared/useSeanReportData'

export default function SeanBudgetAnalysisPage() {
  const { token } = useAuth()
  const { activeLedgerId, currentLedger, currency } = useLedgers()
  if (!activeLedgerId || !currentLedger) return <p>请先选择账本</p>
  const day = Math.max(1, Math.min(28, currentLedger.month_start_day ?? 1))
  return <Center key={JSON.stringify([token, activeLedgerId, day, currency])} ledger={activeLedgerId}
    token={token} currency={currency} day={day} viewer={currentLedger.role === 'viewer'} />
}

function Center({ ledger, token, day, currency, viewer }: {
  ledger: string; token: string; day: number; currency: string; viewer: boolean
}) {
  const current = budgetPeriodLabel(new Date(), day)
  const [key, setKey] = useState(current)
  const [analysisMode, modeSet] = useState('月')
  const [offsets, setOffsets] = useState(false)
  const [receiptMonth, setReceiptMonth] = useState(current)
  const mode = offsets ? '月' : analysisMode
  const selected = offsets ? receiptMonth : key
  const openOffsets = () => {
    setReceiptMonth(analysisMode === '月' ? key : current)
    setOffsets(true)
  }
  const [records, setRecords] = useState<BudgetRecord[]>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const months = budgetMonths(mode, selected, current)
  const boundary = (m: string) => new Date(+m.slice(0, 4), +m.slice(5) - 1, day).toISOString()
  const start = !offsets && mode === '月' ? key.slice(0,4)+'-01' : months[0]
  const end = months[months.length-1]
  const dateFrom = boundary(start)
  const dateTo = boundary(shiftBudgetMonth(end, 1))
  const last = new Date(dateTo)
  last.setDate(last.getDate()-1)
  const report = useSeanReportData({ token, ledgerId: ledger, currency, categories: true, budgets: true,
    periodKey: JSON.stringify([offsets,mode,start,end,day]),
    range: () => ({dateFrom, dateTo, txType:'expense'}) })
  const stamp = report.metadata?.refreshedAt.getTime()
  useEffect(() => {
    let active = true
    setRecords(undefined)
    setError('')
    if (stamp) readBudgetAnalysis(token, ledger, start, end, offsets ? {dateFrom,dateTo} : undefined).then(data => { if (active) setRecords(data) })
      .catch(() => { if (active) setError('对冲记录读取失败，请刷新。') })
    return () => { active = false }
  }, [token, ledger, stamp, refresh, start, end, offsets, dateFrom, dateTo])
  async function save(edit: BudgetEdit) {
    setBusy(true)
    setError('')
    try {
      await saveBudgetAnalysis(token, ledger, edit)
      setRefresh(v => v+1)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败，请刷新后核对金额和分类。')
      return false
    } finally { setBusy(false) }
  }
  const year = +key.slice(0, 4)
  return <main className="mx-auto max-w-[1440px] space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-1"><h1 className="text-2xl font-bold tracking-tight">预算分析中心</h1>
          <DashboardHelp title="预算说明" text={`每月 ${day} 日起算，各期按官方当前月预算计算。${reportScopeText(report.metadata)}`}/></div>
      <div className="flex flex-wrap items-center gap-2">
        {!offsets && <div className="flex rounded-lg bg-muted p-1">{['月','年','近12个月'].map(m =>
          <button key={m} disabled={busy} aria-pressed={mode === m} className="rounded-md px-3 py-1.5 text-sm aria-pressed:bg-background aria-pressed:shadow-sm"
            onClick={() => {modeSet(m); setKey(current)}}>{m}</button>)}</div>}
        {mode === '月' && <MonthSwitcher value={selected} max={current} onChange={offsets ? setReceiptMonth : setKey}/>}
        {mode === '年' && <div className="flex items-center gap-2"><Button variant="outline" aria-label="上一年" onClick={() => setKey((year-1)+'-01')}>‹</Button>
          {year} 年<Button variant="outline" aria-label="下一年" disabled={year >= +current.slice(0,4)} onClick={() => setKey((year+1)+'-01')}>›</Button></div>}
        <Button variant="outline" disabled={busy || report.loading} onClick={() => {setRefresh(v => v+1); void report.load()}}>刷新</Button>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2 border-b">
      {['预算分析','报销对冲'].map((label,i)=><button key={label} disabled={busy} aria-pressed={offsets===!!i}
        className="border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted-foreground aria-pressed:border-primary aria-pressed:text-foreground"
        onClick={()=>{if (!i) setOffsets(false); else if(!offsets) openOffsets()}}>{label}</button>)}
      <small className="ml-auto text-muted-foreground">{offsets?'到账期':'统计期'} {new Date(boundary(months[0])).toLocaleDateString()} – {last.toLocaleDateString()}</small>
    </div>
    <SeanReportScope metadata={report.metadata} progress={report.progress}/>
    {(error || report.error) && <p role="alert" className="text-destructive">{error || '读取预算或交易失败，请刷新。'}</p>}
    {!error && !report.error && (!records || !report.metadata) && <p>正在读取预算与交易…</p>}
    {records && report.metadata && <BudgetAnalysis key={report.scopeKey} {...{months, day, currency, current, records, save, busy, viewer, mode}}
      onOffsets={openOffsets} picker={offsets ? {token, ledgerId:ledger, dateFrom, dateTo:report.metadata.scope.dateTo || dateTo} : undefined}
      transactions={report.transactions} categories={report.categories} budgets={report.budgets}/>}
  </main>
}
