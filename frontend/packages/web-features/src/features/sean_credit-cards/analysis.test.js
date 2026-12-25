import { describe, expect, it } from 'vitest'
import { analyzeCards, summarize } from './analysis'

const base = { id: 'a', currency: 'CNY', billing_day: 10, payment_due_day: 25, balance: -80, credit_limit: 200 }
const now = new Date(2026, 0, 18, 12)
const from = new Date(2025, 1, 1)
function tx(date, amount, fields = {}) {
  return { happened_at: date + 'T08:00:00', amount, tx_type: 'expense', account_id: 'a', ...fields }
}
function model(rows, overrides = {}, total = rows.length) {
  return analyzeCards({ rows, total, accounts: [{ ...base, ...overrides }], from, now })[0]
}

describe('credit card center', () => {
  it('keeps the billed amount separate from subsequent repayment and current debt', () => {
    const c = model([
      tx('2026-01-15', 20, { tx_type: 'transfer', from_account_id: 'cash', to_account_id: 'a' }),
      tx('2026-01-09', 100),
    ])
    expect(c.statement.statementDue).toBe(100)
    expect(c.ordinary.paid).toBe(20)
    expect(c.due).toBe(80)
    expect(c.debt).toBe(80)
    expect(c.usage).toBe(40)
    expect(c.entries).toHaveLength(1)
    expect(c.months[11].amount).toBe(100)
    expect(c.days).toBe(7)
  })
  it('uses official day attribution, including the previous calendar year', () => {
    const rows = [tx('2026-01-10', 60), tx('2025-12-30', 20)]
    expect(model(rows).due).toBe(20)
    expect(model(rows, { billing_day_rule: 'current_cycle' }).due).toBe(80)
    expect(model(rows).months[10].amount).toBe(20)
  })
  it('does not offset another card with a positive balance and orders upcoming dates', () => {
    const late = model([tx('2026-01-02', 80)], { payment_due_day: 30 })
    const today = model([tx('2026-01-02', 80)], { payment_due_day: 18 })
    const credit = model([], { balance: 20, tx_count: 2 })
    expect(credit.usage).toBe(0)
    expect(summarize([late, credit, today])).toMatchObject({
      debt: 160, due: 160, week: 80, month: 160, scheduled: [today, late],
    })
  })
  it('does not invent bills or calendar dates', () => {
    const noBill = model([], { billing_day: null })
    const undated = model([tx('2026-01-03', 80)], { payment_due_day: null })
    expect(summarize([noBill, undated])).toMatchObject({ missing: 1, undated: 1, due: 80, scheduled: [] })
    expect(model([], { initial_balance: -80, tx_count: 0 }).due).toBeNull()
  })
  it('omits incomplete cycles but retains fully covered statements', () => {
    expect(model([tx('2026-01-01', 80)], {}, 11000).due).toBeNull()
    expect(model([tx('2025-12-01', 80)], { tx_count: 1 }, 11000).due).toBe(80)
  })
  it('keeps fees year to date and excludes transfers, unrelated and future spending', () => {
    const fee = { category_name: '信用卡年费' }
    const c = model([tx('2026-01-01', 20, fee), tx('2025-12-31', 1, fee),
      tx('2026-01-02', 5, { note: '信用卡年费' }), tx('2026-01-05', 10, { exclude_from_stats: true }),
      tx('2026-01-02', 33, { account_id: 'other' }), tx('2026-01-19', 30, fee),
      tx('2026-01-01', 44, { tx_type: 'transfer', from_account_id: 'a', to_account_id: 'a' })])
    expect(c.fees).toHaveLength(1)
    expect(c.months[11].amount).toBe(25)
    expect(c.entries).toHaveLength(4)
  })
  it('flags mixed currencies without adding foreign amounts', () => {
    const c = model([tx('2026-01-01', 100, { currency_code: 'USD' })])
    expect(c.due).toBeNull()
    expect(c.skipped).toBe(1)
    expect(c.months[11].amount).toBe(0)
  })
})
