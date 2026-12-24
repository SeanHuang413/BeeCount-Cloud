import { ReportCache } from './sean_shared/SeanReportCache'
import { clearReportReads } from '@beecount/api-client'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { type WorkspaceAccount, type WorkspaceTransaction } from '@beecount/api-client'
import { SeanCreditCardsPanel } from '@beecount/web-features'
import { Button } from '@beecount/ui'
import { useAuth } from '../../context/AuthContext'
import { useSeanRefresh } from '@beecount/web-features'
import { readReportAccounts, readReportTransactions } from './sean_shared/readReportData'

type Snapshot = {
  accounts: WorkspaceAccount[]
  rows: WorkspaceTransaction[]
  now: Date
  from: Date
  total: number
  incompleteAccounts: boolean
}

async function readCards(token: string, active: () => boolean): Promise<Snapshot | null> {
  const result = await readReportAccounts(token, active)
  if (!result || !active()) return null
  const accounts = result.items.filter(a => a.account_type === 'credit_card')
  const now = new Date()
  const from = new Date(now.getFullYear(), now.getMonth() - 11, 1)
  // Cross-ledger scan includes future postings for opening-balance reconstruction.
  const resultRows = accounts.length
    ? await readReportTransactions(token, undefined, { dateFrom: from.toISOString() }, active)
    : { transactions: [], total: 0 }
  if (!resultRows) return null
  const { transactions: rows, total } = resultRows
  return { accounts, now, from, rows, total, incompleteAccounts: result.truncated }
}

export function SeanCreditCardsPage() {
  const { token } = useAuth()
  return <CreditCardsWorkspace key={token} token={token} />
}

function CreditCardsWorkspace({ token }: { token: string }) {
  const [data, setData] = useState<Snapshot | null>(null)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(true)
  const cache = useContext(ReportCache)
  const generation = useRef(0)
  const load = useCallback(async () => {
    const id = ++generation.current
    const active = () => id === generation.current
    setBusy(true)
    setError(false)
    try {
      const next = await (cache?.read(['credit-cards',token],new Date(),
        current=>readCards(token,current)).promise ?? readCards(token,active))
      if (active()) setData(next)
    } catch {
      if (active()) { setData(null); setError(true) }
    } finally {
      if (active()) setBusy(false)
    }
  }, [cache,token])
  useSeanRefresh(() => { void load() })
  useEffect(() => {
    void load()
    let timer: ReturnType<typeof setTimeout>
    function schedule() {
      const now = new Date()
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = setTimeout(() => { void load(); schedule() }, midnight.getTime() - now.getTime())
    }
    schedule()
    return () => { generation.current++; clearTimeout(timer) }
  }, [load])

  return <main className="mx-auto max-w-[1440px] space-y-5">
    <header className="flex items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">信用卡中心</h1>
        <p className="mt-1 text-sm text-muted-foreground">全部可见账本 · 含已隐藏的信用卡 · 按账户原币分组</p>
      </div>
      <Button variant="outline" disabled={busy} onClick={() => { clearReportReads(); void load() }}>{busy ? '读取中…' : '刷新'}</Button>
    </header>
    {error && <p role="alert" className="text-destructive">读取信用卡或交易失败，请刷新重试。</p>}
    {data?.incompleteAccounts && <p role="alert">账户达到 10,000 条上限，部分信用卡可能未列出。</p>}
    {data && (data.accounts.length ? <SeanCreditCardsPanel {...data} /> :
      <div className="rounded-xl border p-8 text-center">未找到信用卡。请在官方账户页面将账户类型设为信用卡。</div>)}
  </main>
}
