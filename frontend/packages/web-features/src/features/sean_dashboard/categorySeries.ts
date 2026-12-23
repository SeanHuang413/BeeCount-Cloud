import { localReportDay } from '../sean_shared/reportData'
import type { analyzePeriod, Period } from './period'

export type CategoryGroup = ReturnType<typeof analyzePeriod>['expensesRank'][number]

export function categorySeries(groups: CategoryGroup[], period: Period, cutoff?: string) {
  const { annual, start, year, lastDay } = period
  const count = annual ? 12 : new Date(year, start.getMonth() + 1, 0).getDate()
  const length = annual ? 7 : 10
  const through = lastDay.slice(0, length)
  const incomplete = cutoff?.slice(0, length)
  const points = Array.from({ length: count }, (_, i) => {
    const key = localReportDay(annual ? new Date(year, i, 1) : new Date(year, start.getMonth(), i + 1)).slice(0, length)
    const valid = key <= through && (!incomplete || key > incomplete)
    return { key, label: String(i + 1) + (annual ? '月' : '日'),
      values: groups.map((): number | null => valid ? 0 : null) }
  })
  groups.forEach((group, index) => {
    for (const tx of group.items) {
      const date = new Date(tx.happened_at)
      const point = points[annual ? date.getMonth() : date.getDate() - 1]
      if (!point || point.values[index] == null) continue
      point.values[index] += Math.round((tx.native_amount ?? tx.amount) * 100)
    }
  })
  for (const point of points) point.values = point.values.map(value => value == null ? null : value / 100)
  return points
}
