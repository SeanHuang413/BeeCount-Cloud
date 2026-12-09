import { describe, expect, it } from 'vitest'
import { investmentChartMonths, investmentHistory, investmentPriceCoverage } from './history'

const account = (extra = {}) => ({ id: 'a', currency: 'CNY', market_value: 0.1, holding_cost: 0.1, total_gain: 0, calculated_total: 100, review_required: false, ...extra })
const capture = accounts => ({ month: '2026-01', captured_at: '2026-01-31T15:55:00Z', data: { accounts } })
describe('observed investment history', () => {
  it('uses the server month at timezone boundaries', () => {
    expect(investmentChartMonths([], 3, '2027-01').map(p => p.month)).toEqual(['2026-11', '2026-12', '2027-01'])
  })
  it('reports quote freshness separately from the time data was collected', () => {
    const row = { captured_at: '2026-01-31T16:05:00Z', timezone: 'Asia/Shanghai', data: { positions: [
      { quantity: 1, currency: 'CNY', account_link_id: 'a', current_price: 12, price_date: '2026-01-31' },
      { quantity: 1, currency: 'CNY', account_link_id: 'a', current_price: null, price_date: null },
      { quantity: 0, currency: 'CNY', account_link_id: 'a', current_price: null, price_date: null },
      { quantity: 1, currency: 'USD', account_link_id: 'a', current_price: 2, price_date: '2026-01-01' },
    ] } }
    expect(investmentPriceCoverage(row, 'all', 'CNY')).toEqual({ oldest: '2026-01-31', latest: '2026-01-31', missing: 1, earlier: 1 })
  })
  it('leaves missing calendar months as gaps, including across years', () => {
    const points = investmentHistory([capture([account()])], 'all', 'CNY')
    const chart = investmentChartMonths(points, 3, new Date(2026, 1, 5))
    expect(chart.map(p => p.month)).toEqual(['2025-12', '2026-01', '2026-02'])
    expect(chart.map(p => p.market)).toEqual([null, 0.1, null])
  })
  it('filters by account and currency, sums in cents and never mutates snapshots', () => {
    const row = capture([account(), account({ id: 'b', market_value: 0.2 }), account({ id: 'usd', currency: 'USD', market_value: 1000 })])
    expect(investmentHistory([row], 'all', 'CNY')[0].market).toBe(0.3)
    expect(investmentHistory([row], 'a', 'CNY')[0].market).toBe(0.1)
    expect(row.data.accounts[0].market_value).toBe(0.1)
  })
  it('keeps missing values and unavailable accounts unknown instead of showing zero', () => {
    expect(investmentHistory([capture([account({ market_value: null, calculated_total: null })])], 'all', 'CNY')[0].market).toBeNull()
    expect(investmentHistory([capture([account({ review_required: true })])], 'all', 'CNY')[0].cost).toBeNull()
    expect(investmentHistory([capture([account()])], 'missing', 'CNY')[0].market).toBeNull()
  })
})
