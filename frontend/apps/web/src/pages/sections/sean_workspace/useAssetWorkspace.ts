import { useEffect, useMemo, useState } from 'react'
import { fetchExchangeRateOverrides, fetchExchangeRates, fetchNetWorthHistory, type WorkspaceAccount } from '@beecount/api-client'
import { loadCreditCardStatementsBatch } from '../../../lib/creditStatementLoader'
import { useDictionary, useWorkspaceRead } from './Workspace'
import type { Snapshot } from './store'

// Derived values belong to exactly one account response. Never apply an old
// statement or conversion to a newer balance, even for the same account ID.
function useDerived<T>(ready: boolean, load: (() => Promise<T>) | null) {
  const [attempt, retry] = useState(0)
  const [result, set] = useState<{ load: typeof load; state: Snapshot<T> }>()
  useEffect(() => {
    if (!load || !ready) return
    let active = true
    void load().then(data => {
      if (active) set({ load, state: { data, pending: false, failed: false } })
    }, () => {
      if (active) set({ load, state: { pending: false, failed: true } })
    })
    return () => { active = false }
  }, [load, attempt, ready])
  if (!load || (!ready && result?.load !== load)) return undefined
  const state = result?.load === load ? result.state : { pending: true, failed: false, data: undefined }
  return { ...state, refresh: async () => { set(undefined); retry(n => n + 1) } }
}

export function useAssetWorkspace(token: string, base: string, currencies: (rows: WorkspaceAccount[]) => Set<string>) {
  const accounts = useDictionary('accounts')
  const rows = useMemo(() => accounts.data?.slice(0, 500) ?? [], [accounts.data])
  const tzOffsetMinutes = -new Date().getTimezoneOffset()
  const history = useWorkspaceRead('history:' + tzOffsetMinutes, () => fetchNetWorthHistory(token, { tzOffsetMinutes }))
  const ready = !accounts.pending && !accounts.failed && rows.length > 0
  const statements = useDerived(ready, useMemo(() => rows.some(a => a.account_type === 'credit_card' && !a.hidden)
    ? () => loadCreditCardStatementsBatch(token, rows) : null, [token, rows]))
  const fx = useDerived(ready, useMemo(() => base && currencies(rows).size > 1
    ? () => Promise.all([fetchExchangeRates(token, base), fetchExchangeRateOverrides(token)]) : null,
  [token, rows, base, currencies]))
  return {
    rows, netWorthHistory: history.data ?? null, creditStatements: statements?.data ?? {},
    rates: fx?.data?.[0] ?? null, rateOverrides: fx?.data?.[1] ?? [],
    tasks: { accounts, history, ...(fx && { rates: fx }), ...(statements && { statements }) },
    refresh: async () => { await Promise.all([accounts.refresh(), history.refresh()]) },
  }
}
