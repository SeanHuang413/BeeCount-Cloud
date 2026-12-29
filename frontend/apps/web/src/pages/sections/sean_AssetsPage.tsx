import { useAvailableFunds } from './sean_shared/availableFunds'
import { clearReportReads } from '@beecount/api-client'
import { ReportCache } from './sean_shared/SeanReportCache'
import { readCardAccounts, readCardSnapshot } from './sean_shared/readCardSnapshot'
import { analyzeSortCards, rankAccounts, type Ranks } from '@beecount/web-features'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import {
  fetchExchangeRateOverrides,
  fetchExchangeRates,
  fetchNetWorthHistory,
  type ExchangeRateOverride,
  type ExchangeRatesResponse,
  type NetWorthHistory,
  type WorkspaceAccount,
} from '@beecount/api-client'
import { SeanAssetsCenterPanel } from '@beecount/web-features'

import { useAuth } from '../../context/AuthContext'
import { useSeanRefresh } from '@beecount/web-features'
import { dispatchOpenDetailAccount } from '../../lib/txDialogEvents'

export function SeanAssetsPage() {
  const cache = useContext(ReportCache)
  const [ranks, setRanks] = useState<Ranks>(new Map())
  const [partial, setPartial] = useState(false)
  const navigate = useNavigate()
  const { token, profileMe } = useAuth()
  const baseCurrency = profileMe?.primary_currency || ''
  const [accounts, setAccounts] = useState<WorkspaceAccount[]>([])
  const funds = useAvailableFunds(token, accounts)
  const [history, setHistory] = useState<NetWorthHistory | null>(null)
  const [rates, setRates] = useState<ExchangeRatesResponse | null>(null)
  const [overrides, setOverrides] = useState<ExchangeRateOverride[]>([])
  const [loading, setLoading] = useState(false)
  const generation = useRef(0)
  const [accountTruncated, setAccountTruncated] = useState(false)
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    const request = ++generation.current
    const current = () => request === generation.current
    setAccounts([]); setHistory(null); setRates(null); setOverrides([]); setAccountTruncated(false)
    setRanks(new Map())
    setPartial(false)
    setLoading(true)
    setError(false)
    try {
      const historyRequest = fetchNetWorthHistory(token, { tzOffsetMinutes: -new Date().getTimezoneOffset() })
        .catch(() => null).then(history => { if (current()) setHistory(history) })
      const accountRows = await readCardAccounts(token, cache, current)
      if (!current() || !accountRows) return
      setAccounts(accountRows.items)
      setAccountTruncated(accountRows.truncated)
      const needsSort = (types: string[]) => accountRows.items.filter(a => types.includes(a.account_type ?? '')).length > 1
      if (needsSort(['bank_card', 'savings_card']) || needsSort(['credit_card'])) {
        void readCardSnapshot(token, cache, accountRows.items, current).then(snapshot => {
          if (!current()) return
          const { rows, now, plans, repayments } = snapshot
          setRanks(rankAccounts(rows, analyzeSortCards(snapshot), now))
          setPartial(snapshot.statementError || rows.length < snapshot.total || !plans ||
            plans.some(p => p.mode !== 'normal' && !repayments?.has(p.account)))
        }).catch(() => { if (current()) setPartial(true) })
      }
      let rateRows: ExchangeRatesResponse | null = null
      let overrideRows: ExchangeRateOverride[] = []
      if (baseCurrency && accountRows.items.some((row) => (row.currency || 'CNY').toUpperCase() !== baseCurrency.toUpperCase())) {
        ;[rateRows, overrideRows] = await Promise.all([
          fetchExchangeRates(token, baseCurrency).catch(() => null),
          fetchExchangeRateOverrides(token).catch(() => []),
        ])
      }
      if (!current()) return
      setRates(rateRows); setOverrides(overrideRows)
      await historyRequest
    } catch {
      if (!current()) return
      setAccounts([])
      setHistory(null)
      setRates(null)
      setOverrides([])
      setError(true)
    } finally {
      if (current()) setLoading(false)
    }
  }, [token, baseCurrency, cache])

  useEffect(() => { void load(); return () => { generation.current++ } }, [load])
  useSeanRefresh(() => { void load() })

  return <div className="mx-auto max-w-[1440px]">{accountTruncated ? <p className="mb-4 text-sm text-expense">账户达到 10,000 条读取上限，资产总览可能不完整。</p> : null}{partial && <p className="text-xs text-muted-foreground">部分流水或还款资料缺失，排序仅参考已读取的数据。</p>}<SeanAssetsCenterPanel
    ranks={ranks} user={profileMe?.user_id}
    accounts={accounts} funds={funds}
    history={history}
    baseCurrency={baseCurrency}
    rates={rates}
    overrides={overrides}
    loading={loading}
    error={error}
    onRefresh={() => { clearReportReads(); void load() }}
    onOpenAccount={(account) => dispatchOpenDetailAccount(account as WorkspaceAccount, { defaultScope: 'all' })}
    onManageAccounts={() => navigate('/app/accounts')}
  /></div>
}
