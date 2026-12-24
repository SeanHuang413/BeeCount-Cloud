import { expect, it } from 'vitest'
import type { WorkspaceTransaction } from '@beecount/api-client'
import { categorySeries } from '../../../packages/web-features/src/features/sean_dashboard/categorySeries'
import { analyzePeriod, dashboardPeriod } from '../../../packages/web-features/src/features/sean_dashboard/period'

const rows = [
  { happened_at: '2024-02-29T10:00:00', amount: 1, native_amount: 0.1 },
  { happened_at: '2024-02-29T11:00:00', amount: 0.2 },
  { happened_at: '2024-02-28T11:00:00', amount: 100, exclude_from_stats: true },
  { happened_at: '2024-02-28T11:00:00', amount: 100, tx_type: 'transfer' },
  { happened_at: '2024-01-01T08:00:00', amount: 5 },
  { happened_at: '2023-12-31T23:59:00', amount: 10 },
].map(tx => ({ category_id: 'a', tx_type: 'expense', ...tx })) as WorkspaceTransaction[]

it('groups local leap-month days and leaves incomplete dates blank', () => {
  const period = dashboardPeriod('2024-02', false, new Date(2024, 2, 1), true)
  const groups = analyzePeriod(rows, period, false).expensesRank
  const points = categorySeries(groups, period, '2024-02-02')
  expect(points).toHaveLength(29)
  expect(points[1].values).toEqual([null])
  expect(points[27].values).toEqual([0])
  expect(points[28].values).toEqual([0.3])
})

it('keeps all twelve months and separates future months from zero activity', () => {
  const period = dashboardPeriod('2024-04', true, new Date(2024, 3, 12), true)
  const groups = analyzePeriod(rows, period, false).expensesRank
  const points = categorySeries(groups, period)
  expect(points).toHaveLength(12)
  expect(points.slice(0, 5).map(p => p.values[0])).toEqual([5, 0.3, 0, 0, null])
})
