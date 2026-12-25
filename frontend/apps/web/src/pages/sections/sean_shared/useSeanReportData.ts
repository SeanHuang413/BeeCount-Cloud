import { readTransactionRange } from './transactionRanges'
import { clearReportReads } from '@beecount/api-client'
import { ReportCache, createReportCache } from './SeanReportCache'
import { useContext, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchReadBudgets, type ReadBudget, type WorkspaceAccount, type WorkspaceCategory, type WorkspaceTransaction } from '@beecount/api-client'
import { prepareReportTransactions } from '@beecount/web-features'
import { useSeanRefresh } from '@beecount/web-features'
import { readReportAccounts, readReportCategories, readReportTransactions, type Progress, type ReportRange } from './readReportData'

type Options = { token: string; ledgerId: string | null; currency: string; periodKey?: string;
  range: () => ReportRange; independentFlow?: boolean; accounts?: boolean; categories?: boolean; budgets?: boolean; originalCurrency?: boolean }
type Data = NonNullable<Awaited<ReturnType<typeof readReportTransactions>>> & {
  accounts: WorkspaceAccount[]; categories: WorkspaceCategory[]; budgets: ReadBudget[];
  entityTruncated: boolean; scope: ReportRange; refreshedAt: Date }

export function useSeanReportData(options: Options) {
  const { token, ledgerId, currency, periodKey = '', independentFlow = false, accounts = false, categories = false, budgets = false, originalCurrency = false } = options
  const key = JSON.stringify([token, ledgerId, currency, periodKey, independentFlow, accounts, categories, budgets, originalCurrency])
  const rangeRef = useRef(options.range); rangeRef.current = options.range
  const generation = useRef(0)
  const [icons, setIcons] = useState<{ key: string; items: WorkspaceCategory[] }>()
  const [result, setResult] = useState<{ key: string; data: Data } | null>(null)
  const [status, setStatus] = useState<{ key: string; loading: boolean; error: boolean; started?: Date }>({ key: '', loading: false, error: false })
  const shared = useContext(ReportCache)
  const cache = useMemo(()=>shared ?? createReportCache(),[shared])
  const [preview, setPreview] = useState<WorkspaceTransaction[]>([])
  const [progress, setProgress] = useState<Progress | null>(null)
  const load = useCallback(async (reuse = false) => {
    if (!reuse) { clearReportReads(); cache.clear() }
    setProgress(null)
    setPreview([])
    const request = ++generation.current
    const current = () => generation.current === request
    setResult(null)
    setIcons(undefined)
    if (!ledgerId) {
      setStatus({ key, loading: false, error: false })
      return
    }
    // Skip an effect discarded immediately by StrictMode or a scope change.
    await Promise.resolve()
    if (!current()) return
    const now = new Date()
    const requested = rangeRef.current()
    const scan = readTransactionRange(cache, token, ledgerId, now, requested, update => {
        if (!current()) return
        if (Array.isArray(update)) setPreview(update)
        else setProgress(update)
      })
    const refreshedAt = scan.now
    setStatus({ key, loading:true, error:false, started:refreshedAt })
    try {
      // Independent summaries can render a completed scan while their secondary
      // account or budget panel is still loading. Never expose page one as a total.
      const flow = scan.promise.then(snapshot => {
        if (snapshot && independentFlow && current()) {
          setResult({ key, data: { ...snapshot.tx, accounts: [], categories: [], budgets: [],
            entityTruncated: false, scope: snapshot.scope, refreshedAt } })
          setProgress(null)
        }
        return snapshot
      })
      const resources = Promise.all([
        accounts ? cache.read(['accounts',token],now,active=>readReportAccounts(token,active),undefined,60_000).promise : null,
        categories ? cache.read(['categories',token,ledgerId],now,active=>readReportCategories(token,ledgerId,active),undefined,300_000).promise.then(rows => {
          if (rows && budgets && current()) setIcons({ key, items: rows.items })
          return rows
        }) : null,
        budgets ? cache.read(['budgets',token,ledgerId],now,()=>fetchReadBudgets(token,ledgerId),undefined,180_000).promise : [] as ReadBudget[],
      ] as const)
      const [snapshot, entities] = await Promise.all([flow, resources.catch(() => null)])
      if (!current()) return
      if (!entities) throw new Error('Report resources unavailable')
      const [accountRows, categoryRows, budgetRows] = entities
      if (!snapshot || (accounts && !accountRows) || (categories && !categoryRows)) throw new Error('Report invalidated')
      const {tx} = snapshot
      setResult({ key, data: { ...tx, accounts: accountRows?.items ?? [], categories: categoryRows?.items ?? [],
        budgets: budgetRows, entityTruncated: Boolean(accountRows?.truncated || categoryRows?.truncated), scope:snapshot.scope, refreshedAt } })
    } catch {
      if (current()) {
        generation.current++
        setProgress(null)
        setStatus({ key, loading: false, error: true, started: refreshedAt })
      }
    }
    finally { if (current()) { setProgress(null); setStatus((old) => ({ ...old, loading: false })) } }
  }, [cache, key, token, ledgerId, independentFlow, accounts, categories, budgets])
  useEffect(() => { void load(true); return () => { generation.current++ } }, [load])
  useSeanRefresh(() => { void load(true) })
  const data = result?.key === key ? result.data : null
  const prepared = useMemo(() => prepareReportTransactions(originalCurrency ? [] : data?.transactions ?? [], currency, data?.refreshedAt), [data?.transactions, data?.refreshedAt, currency, originalCurrency])
  return { transactions: originalCurrency ? data?.transactions ?? [] : prepared.transactions,
    iconCategories: icons?.key === key ? icons.items : undefined,
    accounts: data?.accounts ?? [], categories: data?.categories ?? [], budgets: data?.budgets ?? [],
    loading: Boolean(ledgerId) && (status.key !== key || status.loading), error: status.key === key && status.error,
    started: status.key === key ? status.started : undefined,
    preview: status.key === key && status.loading && progress ? preview : [],
    progress: status.key === key ? progress : null, load, scopeKey: key, metadata: data ? { ...data, ignoredCount: originalCurrency ? 0 : prepared.ignoredCount,
      ignoredCurrencies: originalCurrency ? [] : prepared.ignoredCurrencies, invalidCount: originalCurrency ? 0 : prepared.invalidCount } : null }
}
