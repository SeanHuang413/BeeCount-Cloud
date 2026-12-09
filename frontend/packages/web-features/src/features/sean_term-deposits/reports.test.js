import { describe, expect, it } from 'vitest'
import { maturityDistribution, maturityWindow, summarizeInterest } from './reports'

const term = (date, extra = {}) => ({ id: date, currency: 'CNY', status: 'active', maturity_date: date, principal: 100, expected_interest: 1, ...extra })
describe('term maturity and settled interest reports', () => {
  it('states exact calendar boundaries including leap years', () => {
    expect(maturityWindow('2026-12-05').end).toBe('2027-11-30')
    expect(maturityWindow('2023-03-31').end).toBe('2024-02-29')
  })
  it('includes today, excludes overdue and ended deposits, and keeps 12 months across years', () => {
    const group = maturityDistribution([term('2026-12-04'), term('2026-12-05'), term('2027-11-30'), term('2027-12-01'), term('2027-01-01', { status: 'renewed' })], '2026-12-05')[0]
    expect(group.months).toHaveLength(12)
    expect(group.months[0].principal).toBe(100)
    expect(group.months[11].principal).toBe(100)
    expect(group.months.reduce((v, r) => v + r.principal, 0)).toBe(200)
  })
  it('keeps currencies separate, sums cents and reports unknown interest', () => {
    const groups = maturityDistribution([term('2026-12-05', { principal: 0.1, expected_interest: null }), term('2026-12-06', { principal: 0.2 }), term('2026-12-05', { currency: 'USD' })], '2026-12-05')
    expect(groups.map(g => g.currency)).toEqual(['CNY', 'USD'])
    expect(groups[0].months[0].principal).toBe(0.3)
    expect(groups[0].months[0].unconfirmed).toBe(1)
  })
  it('separates verified and manual interest from receipts needing review', () => {
    expect(summarizeInterest([{ currency: 'CNY', status: 'matched', amount: 0.1 }, { currency: 'CNY', status: 'matched', amount: 0.2 }, { currency: 'CNY', status: 'manual', amount: 5 }, { currency: 'CNY', status: 'deleted', amount: 100 }, { currency: 'USD', status: 'matched', amount: 1 }])).toEqual([
      { currency: 'CNY', matched: 0.3, manual: 5, review: 1 }, { currency: 'USD', matched: 1, manual: 0, review: 0 },
    ])
  })
})
