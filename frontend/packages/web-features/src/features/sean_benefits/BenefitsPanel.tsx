import { clearReportReads } from '@beecount/api-client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw, ShieldCheck } from 'lucide-react'
import { Button, Card } from '@beecount/ui'
import { fetchBalanceSheets, type SheetHistory, fetchBenefits, type BenefitAccount } from '@beecount/api-client'
import { DashboardHelp } from '../sean_dashboard/Help'
import { BenefitReport } from './BenefitReport'

const benefitsHelp = '公积金、社保、医保和保险统一读取本人账本的官方流水。请在 App 记账并同步。当前余额以官方账户为准。'

export function BenefitsPanel({ token, version }: { token: string; version: number }) {
  const [accounts, setAccounts] = useState<BenefitAccount[]>()
  const [history, setHistory] = useState<SheetHistory | null>()
  const [error, fail] = useState('')
  const [loading, setLoading] = useState(true)
  const generation = useRef(0)
  const load = useCallback(async () => {
    const id = ++generation.current
    setLoading(true)
    fail('')
    try {
      const [data, sheets] = await Promise.all([
        fetchBenefits(token), fetchBalanceSheets(token).catch(() => null),
      ])
      if (generation.current === id) {
        setAccounts(data)
        setHistory(sheets)
      }
    } catch (e) {
      if (generation.current === id) fail(e instanceof Error ? e.message : '读取失败，请刷新重试')
    } finally {
      if (generation.current === id) setLoading(false)
    }
  }, [token])
  useEffect(() => {
    void load()
    return () => { generation.current++ }
  }, [load, version])
  return <main className="mx-auto max-w-[1440px] space-y-3 text-sm sm:space-y-4">
    <header className="flex items-center justify-between gap-2 sm:items-start sm:gap-3">
      <div>
        <div className="flex items-center">
          <h1 className="flex items-center gap-1.5 text-base font-bold sm:gap-2 sm:text-2xl sm:font-semibold">
            <ShieldCheck className="size-5 text-primary sm:size-6" />保障与权益
          </h1>
          <span className="inline-flex"><DashboardHelp title="保障与权益说明" text={benefitsHelp} /></span>
        </div>

      </div>
      <Button variant="outline" aria-label="刷新" className="max-sm:w-10 max-sm:border-0 max-sm:px-0 max-sm:bg-transparent"
        disabled={loading} onClick={() => { clearReportReads(); void load() }}>
        <RefreshCw className={'size-4 sm:mr-2' + (loading ? ' animate-spin' : '')} /><span className="hidden sm:inline">刷新</span>
      </Button>
    </header>
    {error && <p role="alert" className="text-destructive">读取失败，请刷新重试。{error}</p>}
    {!accounts && loading && <p role="status">正在读取保障账户…</p>}
    {accounts?.length === 0 && <Card className="space-y-2 p-6"><h2 className="font-semibold">还没有保障账户</h2>
      <p className="text-sm text-muted-foreground">请先在官方「账户」中创建社会保障或保险类型的账户，填写现有余额。社保、医保和公积金可分别建户。</p></Card>}
    {history === null && <p role="alert" className="text-expense">月度资产负债表读取失败，历史余额暂时留空，请刷新重试。</p>}
    {!!accounts?.length && <BenefitReport accounts={accounts} history={history} />}
  </main>
}
