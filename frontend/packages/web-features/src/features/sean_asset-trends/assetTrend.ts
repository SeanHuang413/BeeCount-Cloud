import { previousMonth } from '../sean_balance-sheets/history'
import type { NetWorthHistory, NetWorthHistorySeriesItem } from '@beecount/api-client'

export type SeanAssetTrendRow = NetWorthHistorySeriesItem & {
  netWorthChange: number | null
  assetsChange: number | null
  liabilitiesChange: number | null
}

export function buildSeanAssetTrendRows(history: NetWorthHistory | null): SeanAssetTrendRow[] {
  const chronological = (history?.series ?? []).slice(-12)
  return chronological.map((item, index) => {
    const previous = chronological[index - 1]?.bucket === previousMonth(item.bucket) ? chronological[index - 1] : undefined
    return {
      ...item,
      netWorthChange: previous ? item.net_worth - previous.net_worth : null,
      assetsChange: previous ? item.assets - previous.assets : null,
      liabilitiesChange: previous ? Math.abs(item.liabilities) - Math.abs(previous.liabilities) : null,
    }
  }).reverse()
}

export function assetWindow(series: NetWorthHistorySeriesItem[], point: NetWorthHistorySeriesItem | undefined,
  end: string, range: number, annual: boolean) {
  const lookup = new Map(series.map(row => [row.bucket, row]))
  if (point) lookup.set(point.bucket, point)
  const [year, month] = end.split('-').map(Number)
  const size = annual ? Math.min(range, month) : range
  const data = Array.from({ length: size }, (_, i) => {
    const date = new Date(year, month - size + i, 1)
    const bucket = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0')
    const row = lookup.get(bucket)
    return { bucket, net_worth: row?.net_worth ?? null, assets: row?.assets ?? null,
      debt: row ? Math.abs(row.liabilities) : null }
  })
  const rows = data.flatMap(({ bucket }) => lookup.get(bucket) ?? [])
  const first = data[0]?.net_worth
  const last = data[data.length - 1]?.net_worth
  const growth = data.length > 1 && first != null && first !== 0 && last != null
    ? (last - first) / Math.abs(first) * 100 : null
  const highest = rows.length ? rows.reduce((a, b) => a.net_worth >= b.net_worth ? a : b) : null
  const lowest = rows.length ? rows.reduce((a, b) => a.net_worth <= b.net_worth ? a : b) : null
  return { data, rows, growth, highest, lowest }
}
