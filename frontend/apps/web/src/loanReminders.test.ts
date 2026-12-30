import { expect, it, vi } from 'vitest'
import { analyzeCards } from '../../../packages/web-features/src/features/sean_credit-cards/analysis'
import type { WorkspaceTransaction, CardSettings, WorkspaceAccount } from '@beecount/api-client'
import { readLoanReminders } from '../../../packages/web-features/src/features/sean_credit-cards/loanReminders'
import { buildCashflowForecast } from '../../../packages/web-features/src/features/sean_cashflow-calendar/cashflowForecast'

const mocks = vi.hoisted(() => ({ rows: vi.fn() }))
vi.mock('@beecount/api-client', () => ({
  readCardPlans: async () => [{
    account: 'a', currency: 'CNY', mode: 'loan', due_day: 31,
    plans: [{ method: 'fixed', basis: 'payment', principal: 0, value: 300000, upfront: 0,
      start: '2026-11', terms: 5, paid: 2 }],
  }],
  fetchWorkspaceTransactions: mocks.rows,
}))

const now = new Date(2027, 0, 31, 12)
const rows = [
  { id: '1', tx_type: 'transfer', to_account_id: 'a', amount: 2990, happened_at: '2027-01-30T12:00:00' },
  { id: '2', tx_type: 'income', account_id: 'a', amount: 9, happened_at: '2027-01-30T12:00:00' },
]
for (const type of ['credit_card', 'loan']) {
  it('counts only remaining installments across year and February for ' + type, async () => {
    const accounts = [{ id: 'a', name: '房贷', account_type: type, currency: 'CNY', balance: -9000 }] as WorkspaceAccount[]
    mocks.rows.mockResolvedValue({ items: rows, total: 2 })
    const read = () => readLoanReminders('token', accounts, now, () => true)
    const loans = await read()
    const forecast = buildCashflowForecast([], accounts, 'CNY', 60, now, loans)
    expect(forecast.events.map(e => [e.date, e.amount])).toEqual([
      ['2027-01-31', 1], ['2027-02-28', 3000], ['2027-03-31', 3000],
    ])
    expect(forecast.expectedExpense).toBe(6001)
    expect(buildCashflowForecast([], accounts, 'USD', 60, now, loans).events).toEqual([])
    mocks.rows.mockResolvedValue({ items: [rows[0], { ...rows[1], amount: 10 }], total: 2 })
    expect(buildCashflowForecast([], accounts, 'CNY', 30, now, await read()).expectedExpense).toBe(3000)
    mocks.rows.mockRejectedValue(new Error('offline'))
    expect((await read()).get('a')).toBeNull()
    expect((await readLoanReminders('token', accounts, now, () => true, true)).get('a')?.[0].amount).toBe(3000)
  })
}

it('preserves manual, corrected and matched periods across reclassification and prefers the official date', () => {
  const plans: CardSettings[] = [{ revision: 'r', month: '2027-01', ordinary: null,
    account: 'a', currency: 'CNY', due_day: 5, mode: 'loan', corrections: { '2026-12': 300000 },
    plans: [{ method: 'fixed', basis: 'payment', principal: 0, value: 300000, upfront: 0,
      name: '贷款', low: null, high: null, start: '2025-05', terms: 36, paid: 19 }] }]
  const history = [...rows, { ...rows[1], id: '3', amount: 1 }] as WorkspaceTransaction[]
  for (const type of ['credit_card', 'loan']) {
    const accounts = [{ id: 'a', account_type: type, currency: 'CNY', balance: -45000,
      payment_due_day: 31, billing_day: 10 }] as WorkspaceAccount[]
    const repayments = new Map([['a', { start: 0, rows: history }]])
    const [card] = analyzeCards({ accounts, now, plans, repayments, rows: [], from: now, total: 0 })
    expect(card.plan?.progress[0].paid).toBe(21)
    expect(card.due).toBe(0)
    expect(card.date?.getDate()).toBe(31)
    expect(card.debt).toBe(45000)
  }
  expect(plans[0].plans[0].paid).toBe(19)
})

it('never infers a loan payment from the balance or stale billing fields', async () => {
  const accounts = [{ id: 'new', account_type: 'loan', currency: 'CNY', balance: -90000,
    payment_due_day: 15, billing_day: 5 }] as WorkspaceAccount[]
  const loans = await readLoanReminders('token', accounts, now, () => true)
  expect(loans.get('new')).toBeNull()
  expect(buildCashflowForecast([], accounts, 'CNY', 60, now, loans).events).toEqual([])
  const [card] = analyzeCards({ accounts, now, plans: [], rows: [], from: now, total: 0 })
  expect(card.due).toBeNull()
  expect(card.statement).toBeNull()
})
