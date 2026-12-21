import { expect, test } from 'vitest'
import { dashboardPeriod, analyzePeriod } from './period'
const now = new Date(2026, 2, 31, 10)
const row = (month, amount, tx_type = 'expense') => ({ happened_at: new Date(2026, month - 1, 1).toISOString(), amount, tx_type })
test('monthly window clamps comparison to shorter month and excludes transfers', () => {
  const p = dashboardPeriod('2026-03', false, now, true)
  expect(p.months[0]).toBe('2025-04')
  expect(p.comparisonEnd).toEqual(p.start)
  const a = analyzePeriod([row(2, 5), row(3, 10, 'income'), row(3, 1, 'transfer'), row(3, 0.1),
    { ...row(3, 20), native_amount: 0.2 }, { ...row(3, 2), exclude_from_stats: true }, row(4, 4)], p, false)
  expect([a.before.expense, a.expense, a.net, a.rate]).toEqual([5, 0.3, 9.7, 97])
})
test('annual cutoffs, leap day and future months', () => {
  const p = dashboardPeriod('2024-02', true, new Date(2024, 1, 29), true)
  expect(p.comparisonEnd).toEqual(new Date(2023, 2, 1))
  const a = analyzePeriod([], p, false)
  expect(a.elapsed).toBe(2)
  expect(a.trend[2].income).toBeNull()
  expect(a.rate).toBeNull()
})
test('historical year ends in December and truncation suppresses comparisons', () => {
  const p = dashboardPeriod('2025-04', true, now, true)
  expect(p.lastDay).toBe('2025-12-31')
  expect(analyzePeriod([], p, true).before).toBeNull()
})
