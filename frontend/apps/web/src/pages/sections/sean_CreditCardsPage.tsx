import { ReportCache } from './sean_shared/SeanReportCache'
import { clearReportReads, saveCardPlans } from '@beecount/api-client'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { readRepayments, SeanCreditCardsPanel } from '@beecount/web-features'
import { Button } from '@beecount/ui'
import { useAuth } from '../../context/AuthContext'
import { useSeanRefresh } from '@beecount/web-features'
import { readCardAccounts, readCardSnapshot, type CardSnapshot } from './sean_shared/readCardSnapshot'

type Snapshot = CardSnapshot & { incompleteAccounts: boolean }

export function SeanCreditCardsPage() {
  const { token } = useAuth()
  return <CreditCardsWorkspace key={token} token={token} />
}

function CreditCardsWorkspace({ token }: { token: string }) {
  const [data, setData] = useState<Snapshot | null>(null)
  const { profileMe } = useAuth()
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
      const result = await readCardAccounts(token, cache, active)
      if (!active() || !result) return
      if (!result.items.some(a => a.account_type === 'credit_card' || a.account_type === 'loan')) {
        setData({ accounts: [], now: new Date(), from: new Date(), plans: [], repayments: undefined, rows: [], total: 0, statementError: false, incompleteAccounts: result.truncated })
        return
      }
      const snapshot = await readCardSnapshot(token, cache, result.items, active, preview => {
        if (active()) setData(previous => previous && !previous.pending && previous.accounts.length
          ? previous : { ...preview, incompleteAccounts: result.truncated })
      })
      if (active()) setData({ ...snapshot, incompleteAccounts: result.truncated })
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

  return <main className="mx-auto max-w-[1440px] space-y-2 sm:space-y-5">
    <header className="flex items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold sm:text-2xl">信用卡与贷款中心</h1>
        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">全部可见账本 · 含已隐藏的信用卡和贷款 · 按账户原币分组</p>
      </div>
      <Button className="shrink-0" variant="outline" disabled={busy} onClick={() => { clearReportReads(); void load() }}>{busy ? '读取中…' : '刷新'}</Button>
    </header>
    {error && <p role="alert" className="text-destructive">读取账户或交易失败，请刷新重试。</p>}
    {data?.incompleteAccounts && <p role="alert">账户达到 10,000 条上限，部分账户可能未列出。</p>}
    {data && (data.accounts.length ? <SeanCreditCardsPanel {...data} user={profileMe?.user_id} save={async (body,saved)=>{
      const before=generation.current
      const result=await saveCardPlans(token,body)
      saved()
      if (busy || before!==generation.current || data.pending || !data.plans || data.now.toDateString()!==new Date().toDateString()) {
        await load()
        return
      }
      const id=++generation.current
      const active=()=>generation.current===id
      const now=new Date()
      const plans=data.plans.filter(p=>p.account!==body.account)
      const repayments=new Map(data.repayments)
      repayments.delete(body.account)
      if (result) {
        plans.push(result)
        const history=await readRepayments(token,{accounts:data.accounts,now},[result],active).catch(()=>undefined)
        const slice=history?.get(body.account)
        if (slice) repayments.set(body.account,slice)
      }
      if (active()) setData({...data,now,plans,repayments})
    }} /> :
      <div className="rounded-xl border p-8 text-center">未找到信用卡或贷款账户。</div>)}
  </main>
}
