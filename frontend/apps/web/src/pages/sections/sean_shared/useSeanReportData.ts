import { ReportCache } from './SeanReportCache'
import { useContext, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchReadBudgets, type ReadBudget, type WorkspaceAccount, type WorkspaceCategory } from '@beecount/api-client'
import { prepareReportTransactions } from '@beecount/web-features'
import { useSyncRefresh } from '../../../context/SyncSocketContext'
import { readReportAccounts, readReportCategories, readReportTransactions, type Progress, type ReportRange } from './readReportData'

type Options = { token: string; ledgerId: string | null; currency: string; periodKey?: string;
  range: () => ReportRange; accounts?: boolean; categories?: boolean; budgets?: boolean; originalCurrency?: boolean }
type Data = NonNullable<Awaited<ReturnType<typeof readReportTransactions>>> & {
  accounts: WorkspaceAccount[]; categories: WorkspaceCategory[]; budgets: ReadBudget[];
  entityTruncated: boolean; scope: ReportRange; refreshedAt: Date }

export function useSeanReportData(options: Options) {
  const { token, ledgerId, currency, periodKey = '', accounts = false, categories = false, budgets = false, originalCurrency = false } = options
  const key = JSON.stringify([token, ledgerId, currency, periodKey, accounts, categories, budgets, originalCurrency])
  const rangeRef = useRef(options.range); rangeRef.current = options.range
  const generation = useRef(0)
  const [result, setResult] = useState<{ key: string; data: Data } | null>(null)
  const [status, setStatus] = useState<{ key: string; loading: boolean; error: boolean; started?: Date }>({ key: '', loading: false, error: false })
  const cache = useContext(ReportCache)
  const [progress, setProgress] = useState<Progress | null>(null)
  const load = useCallback(async (reuse = false) => {
    setProgress(null)
    const request = ++generation.current
    const current = () => generation.current === request
    setResult(null)
    if (!ledgerId) {
      setStatus({ key, loading: false, error: false })
      return
    }
    // Skip an effect discarded immediately by StrictMode or a scope change.
    await Promise.resolve()
    if (!current()) return
    const now = new Date()
    const requested = rangeRef.current()
    const end = requested.dateTo && new Date(requested.dateTo) < now ? requested.dateTo : undefined
    const scan = cache?.begin(JSON.stringify([token, ledgerId, requested.dateFrom, end, requested.txType]), now, reuse)
    const refreshedAt = scan?.hit?.now ?? now
    setStatus({ key, loading: true, error: false, started: refreshedAt })
    const scope = scan?.hit?.scope ?? { ...requested, dateTo: end ?? now.toISOString() }
    try {
      const [tx, accountRows, categoryRows, budgetRows] = await Promise.all([
        scan?.hit?.tx ?? readReportTransactions(token, ledgerId, scope, current, setProgress),
        accounts ? readReportAccounts(token, current) : null,
        categories ? readReportCategories(token, ledgerId, current) : null,
        budgets ? fetchReadBudgets(token, ledgerId) : [] as ReadBudget[],
      ])
      if (!current() || !tx) return
      scan?.save({ tx, scope, now: refreshedAt })
      setResult({ key, data: { ...tx, accounts: accountRows?.items ?? [], categories: categoryRows?.items ?? [],
        budgets: budgetRows, entityTruncated: Boolean(accountRows?.truncated || categoryRows?.truncated), scope, refreshedAt } })
    } catch {
      if (current()) {
        generation.current++
        setProgress(null)
        setStatus({ key, loading: false, error: true, started: refreshedAt })
      }
    }
    finally { if (current()) { setProgress(null); setStatus((old) => ({ ...old, loading: false })) } }
  }, [cache, key, token, ledgerId, accounts, categories, budgets])
  useEffect(() => { void load(generation.current === 0); return () => { generation.current++ } }, [load])
  useSyncRefresh(() => { void load() })
  const data = result?.key === key ? result.data : null
  const prepared = useMemo(() => prepareReportTransactions(originalCurrency ? [] : data?.transactions ?? [], currency, data?.refreshedAt), [data, currency, originalCurrency])
  return { transactions: originalCurrency ? data?.transactions ?? [] : prepared.transactions,
    accounts: data?.accounts ?? [], categories: data?.categories ?? [], budgets: data?.budgets ?? [],
    loading: Boolean(ledgerId) && (status.key !== key || status.loading), error: status.key === key && status.error,
    started: status.key === key ? status.started : undefined,
    progress: status.key === key ? progress : null, load, scopeKey: key, metadata: data ? { ...data, ignoredCount: originalCurrency ? 0 : prepared.ignoredCount,
      ignoredCurrencies: originalCurrency ? [] : prepared.ignoredCurrencies, invalidCount: originalCurrency ? 0 : prepared.invalidCount } : null }
}
