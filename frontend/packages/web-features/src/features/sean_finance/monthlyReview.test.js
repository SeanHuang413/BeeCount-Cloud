import { describe, expect, it } from 'vitest'
import { analyzeMonthlyReview } from './monthlyReview'

describe('monthly review', () => {
  it('uses the previous calendar month across years and excludes transfers and excluded rows', () => {
    const tx = (id, month, kind, amount, extra = {}) => ({ id, happened_at: `${month}-15T12:00:00+08:00`, tx_type: kind, amount, category_id: 'food', category_name: '餐饮', ...extra })
    const result = analyzeMonthlyReview([tx('a', '2025-12', 'expense', 20), tx('b', '2026-01', 'expense', 30), tx('c', '2026-01', 'income', 100), tx('d', '2026-01', 'transfer', 999), tx('e', '2026-01', 'expense', 999, { exclude_from_stats: true })], '2026-01')
    expect(result.previousKey).toBe('2025-12'); expect(result.balance).toBe(70); expect(result.expenseChange).toBe(10); expect(result.categories[0].change).toBe(10)
  })
  it('uses prepared base-currency snapshots and keeps an empty month at zero', () => {
    const rows = [{ id: 'usd', happened_at: '2026-06-10T12:00:00Z', tx_type: 'expense', amount: 10, native_amount: 72 }]
    expect(analyzeMonthlyReview(rows, '2026-06').expense).toBe(72)
    expect(analyzeMonthlyReview(rows, '2026-07').balance).toBe(0)
    expect(analyzeMonthlyReview(rows, '2026-07').previousExpense).toBe(72)
  })
})
