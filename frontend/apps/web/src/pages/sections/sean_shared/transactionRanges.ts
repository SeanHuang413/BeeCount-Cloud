import type { WorkspaceTransaction } from '@beecount/api-client'
import type { createReportCache } from './SeanReportCache'
import { readReportTransactions, REPORT_LIMIT, type ReportRange, type Progress } from './readReportData'

type Cache = ReturnType<typeof createReportCache>
type Snapshot = { tx: NonNullable<Awaited<ReturnType<typeof readReportTransactions>>>; scope: ReportRange }
type Update = (data: Progress | WorkspaceTransaction[]) => void
const start = (range: ReportRange) => range.dateFrom ? Date.parse(range.dateFrom) : -Infinity

// Only completed, untruncated ledger scans can cover a different time window.
// Derived views keep the original timestamp and never renew the source's lifetime.
export function readTransactionRange(cache: Cache, token: string, ledger: string, now: Date,
  range: ReportRange, update: Update, limit = REPORT_LIMIT) {
  const until = range.dateTo && Date.parse(range.dateTo) < +now ? range.dateTo : undefined
  const scope = { ...range, dateTo: until ?? now.toISOString() }
  const key = ['transactions', token, ledger, range.dateFrom, until, range.txType, limit]
  function scan() {
    return cache.read(key, now, async (active,publish) => {
      const tx = await readReportTransactions(token, ledger, scope, active, publish, limit,
        range.txType === 'expense' ? publish : undefined)
      return tx && { tx, scope }
    }, update, 60_000)
  }
  const from = start(range)
  if (!Number.isFinite(from)) return scan()
  const candidates = cache.completed(now, 'transactions').filter(entry => {
    const [, session, id, , end, type] = entry.parts
    if (session !== token || ledger !== id || (type && type !== range.txType)) return false
    const { tx, scope: previous } = entry.value as Snapshot
    if (tx.truncated || tx.total !== tx.transactions.length || !previous.dateTo) return false
    if (until ? Date.parse(previous.dateTo) < Date.parse(until) : end != null) return false
    return start(previous) < Date.parse(scope.dateTo)
  }).sort((a,b) => +b.now - +a.now)
  const exact = candidates.find(e => e.parts[3] === range.dateFrom && e.parts[4] === until && e.parts[5] === range.txType && e.parts[6] === limit)
  if (exact) return scan()
  const source = candidates.find(e => start((e.value as Snapshot).scope) <= from)
    ?? candidates.find(e => start((e.value as Snapshot).scope) > from)
  if (!source) return scan()
  const { tx, scope: previous } = source.value as Snapshot
  const dateTo = until ?? previous.dateTo!
  const stop = Date.parse(dateTo)
  if (stop <= from) return scan()
  const rows: WorkspaceTransaction[] = []
  const seen = new Set<string>()
  for (const row of tx.transactions) {
    const time = Date.parse(row.happened_at)
    if (!Number.isFinite(time)) return scan()
    if (time < from || time >= stop || (range.txType && row.tx_type !== range.txType)) continue
    const id = JSON.stringify([row.ledger_id, row.id])
    if (seen.has(id)) return scan()
    seen.add(id)
    rows.push(row)
  }
  const result = (transactions: WorkspaceTransaction[], total = transactions.length) => ({
    scope: { ...range, dateTo }, tx: { transactions: transactions.slice(0, limit), total, truncated: total > Math.min(limit, transactions.length) },
  })
  if (start(previous) <= from) return { now: source.now, promise: Promise.resolve(result(rows)) }
  const capacity = limit - rows.length
  if (capacity <= 0) return scan()
  const gap = { ...range, dateTo: previous.dateFrom }
  const earlier = cache.read(['range-prefix', token, ledger, gap, capacity], now, (active,publish) =>
    readReportTransactions(token, ledger, gap, active, publish, capacity), update, 60_000)
  return { now: source.now, promise: earlier.promise.then(extra => {
    if (!extra) return null
    // The backend orders newest first. Disjoint half-open intervals must never overlap.
    const combined = rows.concat(extra.transactions)
    if (new Set(combined.map(t => JSON.stringify([t.ledger_id, t.id]))).size !== combined.length)
      throw new Error('Report changed between date ranges')
    return result(combined, rows.length + extra.total)
  }) }
}
