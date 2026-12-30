import { fetchBalanceSheets, previewBalanceSheet } from '@beecount/api-client'
import type { BalanceSheet, NetWorthHistorySeriesItem, SheetHistory } from '@beecount/api-client'

export function previousMonth(month: string) {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7)
}

export function sheetSource(row?: BalanceSheet) {
  if (!row) return '缺少月报'
  if (row.correction) return '归档修正版'
  if (row.source === 'manual') return '手动重算'
  if (row.source === 'fill') return '历史补齐'
  return row.archived_at ? '月末归档' : '实时账户余额'
}

export function sheetSeries(history: SheetHistory, currency: string): NetWorthHistorySeriesItem[] {
  return history.rows.flatMap(({ month, values, currency: code }) =>
    month < history.month && values && currency && code === currency
      ? [{ bucket: month, assets: values.assets, liabilities: -values.debt, net_worth: values.net }]
      : []).sort((a, b) => a.bucket.localeCompare(b.bucket))
}

export function compareSheets(history: SheetHistory, month: string, live?: BalanceSheet) {
  const saved = history.rows.filter(r => r.month < history.month)
  const closing = month === history.month && live?.month === month ? live : saved.find(r => r.month === month)
  const opening = saved.find(r => r.month === previousMonth(month))
  const change = closing?.values && opening?.values && closing.currency === opening.currency
    ? +(closing.values.net - opening.values.net).toFixed(2) : null
  return { closing, opening, change, stale: history.stale?.includes(month) }
}
export type SheetComparison = ReturnType<typeof compareSheets>

export async function fetchSheetComparison(token: string, month: string) {
  const history = await fetchBalanceSheets(token)
  const live = month === history.month ? await previewBalanceSheet(token) : undefined
  return compareSheets(history, month, live)
}
