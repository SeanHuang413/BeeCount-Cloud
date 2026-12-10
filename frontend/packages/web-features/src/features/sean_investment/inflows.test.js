import { beforeEach, describe, expect, it, vi } from 'vitest'
import { monthlyInvestmentInflows, purchaseCents, readInvestmentInflows } from './inflows'
import { fetchInvestments, fetchInvestmentTrades } from '@beecount/api-client'

vi.mock('@beecount/api-client', () => ({ fetchInvestments: vi.fn(), fetchInvestmentTrades: vi.fn() }))
const position = (fields = {}) => ({ id: 'p', account_link_id: 'a', currency: 'CNY', ...fields })
const trade = (fields = {}) => ({ id: 't', position_id: 'p', action: 'buy', quantity: 100, unit_price: 10, fee: 5, deleted: false, happened_at: '2026-02-01T00:00:00Z', ...fields })
const months = ['2026-01', '2026-02', '2026-03']
const calculate = (rows, positions = [position()], account = 'all', currency = 'CNY') => monthlyInvestmentInflows(rows, positions, months, account, currency, 'Asia/Shanghai', new Date('2026-03-10T00:00:00Z'))

describe('monthly purchase outflows', () => {
  it('carries opening capital into every month and deducts net sale receipts', () => {
    const result = calculate([
      trade({ happened_at: '2025-12-01T00:00:00Z' }),
      trade({ action: 'sell', quantity: 40, unit_price: 12, fee: 5, happened_at: '2026-01-10T00:00:00Z' }),
      trade({ quantity: 20, unit_price: 11, fee: 2 }),
      trade({ action: 'rights', quantity: 10, unit_price: 10, fee: 1, happened_at: '2026-03-01T00:00:00Z' }),
      trade({ action: 'sell', quantity: 80, unit_price: 20, fee: 10, happened_at: '2026-03-02T00:00:00Z' }),
    ])
    expect(result.opening).toBe(1005)
    expect(result.points.map(point => point.net)).toEqual([530, 752, -737])
    expect(result.points.map(point => point.investment)).toEqual([0, 222, 101])
  })
  it('keeps the same cumulative endpoint when shortening the display window', () => {
    const trades = [trade({ happened_at: '2025-06-01T00:00:00Z' }), trade(), trade({ action: 'sell', quantity: 50, unit_price: 11, happened_at: '2026-03-01T00:00:00Z' })]
    const full = calculate(trades)
    const short = monthlyInvestmentInflows(trades, [position()], ['2026-03'], 'all', 'CNY', 'Asia/Shanghai', new Date('2026-03-10'))
    expect(full.points[2].net).toBe(short.points[0].net)
    expect(short.opening).toBe(2010)
    expect(short.points[0].investment).toBe(0)
  })
  it('preserves zero months, fully recovered capital and excludes non-capital events', () => {
    const result = calculate([trade({ happened_at: '2025-01-01T00:00:00Z' }), trade({ action: 'sell', unit_price: 15 }), ...['dividend', 'reinvest', 'bonus', 'split', 'fee'].map(action => trade({ action }))])
    expect(result.points.map(point => point.net)).toEqual([1005, -490, -490])
    expect(result.points.map(point => point.investment)).toEqual([0, 0, 0])
  })
  it('marks opening capital unknown when older transactions cannot be matched', () => {
    const result = calculate([trade({ happened_at: '2020-01-01T00:00:00Z', position_id: 'missing' })])
    expect(result.opening).toBeNull()
    expect(result.points.every(point => point.net === null && point.investment === null)).toBe(true)
  })
  it('matches half-up gross rounding with eight-place quantities and fees', () => {
    expect(purchaseCents(1, 1.005, 0.01)).toBe(102)
    expect(purchaseCents(0.12345678, 100, 0.01)).toBe(1236)
    expect(purchaseCents(100, 10, 5)).toBe(100500)
  })
  it('counts buys and rights, not sells, dividends, fees or reinvested income', () => {
    const rows = ['buy', 'rights', 'sell', 'dividend', 'fee', 'reinvest', 'bonus', 'split'].map(action => trade({ action }))
    expect(calculate(rows).points.map(point => point.investment)).toEqual([0, 2010, 0])
  })
  it('uses cloud-zone months across UTC boundaries and excludes future/deleted/out-of-range trades', () => {
    const result = calculate([trade({ happened_at: '2026-01-31T16:00:00Z' }), trade({ happened_at: '2026-03-11T00:00:00Z' }), trade({ deleted: true }), trade({ happened_at: '2025-12-01T00:00:00Z' })])
    expect(result.points.map(point => point.investment)).toEqual([0, 1005, 0])
  })
  it('separates currencies/accounts and preserves cent sums', () => {
    const rows = [trade({ quantity: 1, unit_price: 0.1, fee: 0 }), trade({ quantity: 1, unit_price: 0.2, fee: 0 }), trade({ position_id: 'usd' }), trade({ position_id: 'other' })]
    const positions = [position(), position({ id: 'usd', currency: 'USD' }), position({ id: 'other', account_link_id: 'b' })]
    expect(calculate(rows, positions, 'a').points[1].investment).toBe(0.3)
    expect(calculate(rows, positions, 'all', 'USD').points[1].investment).toBe(1005)
  })
  it('marks amounts unknown when purchases cannot be assigned to a position', () => {
    const result = calculate([trade({ position_id: 'missing' })])
    expect(result.unmatched).toBe(1)
    expect(result.points.every(point => point.investment === null)).toBe(true)
  })
})

describe('bounded outflow reader', () => {
  beforeEach(() => { vi.resetAllMocks(); fetchInvestments.mockResolvedValue({ accounts: [], positions: [] }) })
  it('reads every page, flags overlapping pages and sends fixed date boundaries', async () => {
    fetchInvestmentTrades.mockResolvedValueOnce({ items: [trade()], total: 2, limit: 1 })
      .mockResolvedValueOnce({ items: [trade()], total: 2, limit: 1 })
    const result = await readInvestmentInflows('token', '2026-03-10T00:00:00Z', () => true)
    expect(result.trades).toHaveLength(1)
    expect(result.truncated).toBe(true)
    expect(fetchInvestmentTrades.mock.calls.map(call => call[1].offset)).toEqual([0, 1])
    expect(fetchInvestmentTrades.mock.calls[0][1].date_to).toBe('2026-03-10T00:00:00Z')
    expect(fetchInvestmentTrades.mock.calls[0][1].date_from).toBeUndefined()
  })
  it('keeps complete stable pages and flags changed counts or missing pages', async () => {
    fetchInvestmentTrades.mockResolvedValueOnce({ items: [trade({ id: 'a' })], total: 2, limit: 1 })
      .mockResolvedValueOnce({ items: [trade({ id: 'b' })], total: 2, limit: 1 })
    expect((await readInvestmentInflows('token', '2026-03-10T00:00:00Z', () => true)).truncated).toBe(false)
    fetchInvestmentTrades.mockResolvedValueOnce({ items: [trade()], total: 2, limit: 1 })
      .mockResolvedValueOnce({ items: [], total: 1, limit: 1 })
    expect((await readInvestmentInflows('token', '2026-03-10T00:00:00Z', () => true)).truncated).toBe(true)
  })
  it('stops at the limit and reports truncation instead of complete monthly amounts', async () => {
    fetchInvestmentTrades.mockImplementation(async (_, { offset }) => ({ items: [trade({ id: String(offset) })], total: 10001, limit: 100 }))
    const result = await readInvestmentInflows('token', '2026-03-10T00:00:00Z', () => true)
    expect(fetchInvestmentTrades).toHaveBeenCalledTimes(100)
    expect(result.truncated).toBe(true)
  })
  it('stops scheduling pages after navigation', async () => {
    const result = await readInvestmentInflows('token', '2026-03-10T00:00:00Z', () => false)
    expect(fetchInvestmentTrades).not.toHaveBeenCalled()
    expect(result.trades).toEqual([])
  })
})
