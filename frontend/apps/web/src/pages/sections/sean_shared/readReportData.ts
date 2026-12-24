import { fetchWorkspaceTransactions, fetchWorkspaceCategories, fetchWorkspaceAccounts } from '@beecount/api-client'
import type { WorkspaceTransaction } from '@beecount/api-client'

export const REPORT_LIMIT = 10000
const PAGE_SIZE = 2000
export type ReportRange = { dateFrom?: string; dateTo?: string; txType?: 'expense' }
export type Progress = { loaded: number; target: number }

export async function readReportTransactions(token: string, ledgerId: string | undefined, range: ReportRange,
  current = () => true, progress?: (value: Progress) => void, capacity = REPORT_LIMIT, preview?: (rows: WorkspaceTransaction[]) => void) {
  if (!current()) return null
  const fetchPage = (offset: number) => fetchWorkspaceTransactions(token, {
    ...(ledgerId === undefined ? {} : { ledgerId }), ...range, limit: Math.min(PAGE_SIZE, capacity - offset), offset,
  })
  const first = await fetchPage(0)
  if (!current()) return null
  const transactions: WorkspaceTransaction[] = [...first.items]
  const total = first.total
  const target = Math.min(total, capacity)
  let next = PAGE_SIZE
  let loaded = transactions.length
  let failed = false
  const pages: WorkspaceTransaction[][] = []
  async function worker() {
    while (!failed && current() && next < target) {
      const offset = next
      next += PAGE_SIZE
      const page = await fetchPage(offset)
      if (failed || !current()) return
      if (page.total !== total || page.items.length !== Math.min(PAGE_SIZE, target - offset)) {
        throw new Error('Report changed during pagination')
      }
      pages[offset / PAGE_SIZE - 1] = page.items
      loaded += page.items.length
      progress?.({ loaded, target })
    }
  }
  if (loaded === PAGE_SIZE && loaded < target) {
    preview?.(first.items.filter(t=>!t.exclude_from_budget).slice(0, 5))
    progress?.({ loaded, target })
    try {
      await Promise.all([worker(), worker(), worker()])
    } catch (error) {
      failed = true
      throw error
    }
    if (!current()) return null
    for (const page of pages) transactions.push(...page)
  }
  return { transactions, total, truncated: transactions.length < total }
}

export async function readReportEntities<T>(fetchPage: (offset: number) => Promise<T[]>, current = () => true) {
  const items: T[] = []
  let full = false
  for (let offset = 0; offset < REPORT_LIMIT; offset += PAGE_SIZE) {
    if (!current()) return null
    const page = await fetchPage(offset)
    if (!current()) return null
    items.push(...page); full = page.length === PAGE_SIZE
    if (!full) break
  }
  return { items, truncated: full && items.length >= REPORT_LIMIT }
}
export const readReportCategories = (token: string, ledgerId: string, current?: () => boolean) =>
  readReportEntities((offset) => fetchWorkspaceCategories(token, { ledgerId, limit: PAGE_SIZE, offset }), current)
export const readReportAccounts = (token: string, current?: () => boolean) =>
  readReportEntities((offset) => fetchWorkspaceAccounts(token, { limit: PAGE_SIZE, offset }), current)


// The selected month is already complete. Only fetch the disjoint earlier interval.
export async function readBudgetEarlier(token: string, ledger: string, from: string, until: string,
  monthCount: number, current: () => boolean, progress: (value: Progress) => void) {
  const capacity = REPORT_LIMIT - monthCount
  if (capacity <= 0) return null
  return readReportTransactions(token, ledger, {dateFrom:from,dateTo:until,txType:'expense'},
    current, progress, capacity)
}
