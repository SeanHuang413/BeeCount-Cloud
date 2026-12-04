import { describe, expect, it } from 'vitest'
import { groupInvestments, investmentDateRange } from './format'

const position = (fields = {}) => ({ label: '养老', currency: 'CNY', quantity: 100, holding_cost: 1005, market_value: 1200,
  realized_gain: 0, dividends: 0, extra_fees: 0, ...fields })
describe('investment group reporting', () => {
  it('keeps currencies separate and includes realized gains of closed positions', () => {
    const rows = groupInvestments([position(), position({ quantity: 0, holding_cost: 0, market_value: 0, realized_gain: 90, dividends: 10, extra_fees: 5 }), position({ currency: 'USD' })])
    expect(rows.find(row => row.currency === 'CNY')).toMatchObject({ count: 1, cost: 1005, market: 1200, realized: 90, gain: 290 })
    expect(rows.find(row => row.currency === 'USD')).toMatchObject({ count: 1, market: 1200, gain: 195 })
  })
  it('does not turn missing market prices into zero values or mix labels', () => {
    const groups = groupInvestments([position({ market_value: null }), position({ label: '' })])
    expect(groups.find(row => row.label === '养老')).toMatchObject({ market: null, gain: null, missing: 1 })
    expect(groups.find(row => row.label === '未分类')).toMatchObject({ gain: 195 })
  })
  it('queries a full local calendar day with an exclusive next-day boundary', () => {
    const range = investmentDateRange('day', '2026-12-04', '')
    const from = new Date(range.date_from), to = new Date(range.date_to)
    expect([from.getFullYear(), from.getMonth(), from.getDate(), from.getHours()]).toEqual([2026, 11, 4, 0])
    expect([to.getFullYear(), to.getMonth(), to.getDate(), to.getHours()]).toEqual([2026, 11, 5, 0])
  })
  it('includes the entire final date across year and leap-month boundaries', () => {
    const yearRange = investmentDateRange('range', '2026-12-31', '2027-01-01')
    const end = new Date(yearRange.date_to)
    expect([end.getFullYear(), end.getMonth(), end.getDate()]).toEqual([2027, 0, 2])
    const leapEnd = new Date(investmentDateRange('day', '2024-02-29', '').date_to)
    expect([leapEnd.getMonth(), leapEnd.getDate()]).toEqual([2, 1])
    expect(investmentDateRange('all', '', '')).toEqual({})
  })
  it('rejects incomplete, impossible and reversed date ranges', () => {
    expect(() => investmentDateRange('day', '', '')).toThrow()
    expect(() => investmentDateRange('day', '2026-02-30', '')).toThrow()
    expect(() => investmentDateRange('range', '2026-12-04', '2026-12-03')).toThrow()
  })
})
