import { createReportCache } from './SeanReportCache'
import { expect, it, vi } from 'vitest'
import type { WorkspaceAccount, WorkspaceTransaction } from '@beecount/api-client'
import { monthlyCard } from './monthlyCard'
import { fetchAccountTransactionsSince } from '../../../lib/creditStatementLoader'

vi.mock('../../../lib/creditStatementLoader', () => ({ fetchAccountTransactionsSince: vi.fn() }))
const card = { id: 'cc', balance: -70, currency: 'CNY', billing_day: 25, payment_due_day: 5, tx_count: 2 } as WorkspaceAccount

it('keeps the bill due this month after the next statement and deducts repayments once', async () => {
  const items = [
    { tx_type: 'expense', account_id: 'cc', amount: 100, happened_at: '2025-12-20T12:00:00' },
    { tx_type: 'transfer', to_account_id: 'cc', amount: 30, happened_at: '2026-01-03T12:00:00' },
  ] as WorkspaceTransaction[]
  vi.mocked(fetchAccountTransactionsSince).mockResolvedValueOnce({ items, truncated: false })
  expect(await monthlyCard('token', card, new Date(2026, 0, 28))).toEqual({ due: new Date(2026, 0, 5), amount: 70 })
})

it('does not count an unissued or truncated statement', async () => {
  expect((await monthlyCard('token', { ...card, billing_day: 2 }, new Date(2026, 0, 1)))?.amount).toBeNull()
  vi.mocked(fetchAccountTransactionsSince).mockResolvedValueOnce({ items: [], truncated: true })
  expect(await monthlyCard('token', card, new Date(2026, 0, 3))).toBeNull()
})

it('shows the historical statement before repayments even if paid in full later', async () => {
  const items = [
    { tx_type: 'expense', account_id: 'cc', amount: 100, happened_at: '2025-12-20T12:00:00' },
    { tx_type: 'transfer', to_account_id: 'cc', amount: 100, happened_at: '2026-01-03T12:00:00' },
  ] as WorkspaceTransaction[]
  vi.mocked(fetchAccountTransactionsSince).mockResolvedValueOnce({ items, truncated: false })
  expect(await monthlyCard('token', { ...card, balance: 0 }, new Date(2026, 0, 31), true))
    .toEqual({ due: new Date(2026, 0, 5), amount: 100 })
})

it('uses the complete global card scan for monthly reminders without a second transfer query', async () => {
  const cache = createReportCache()
  const transactions = [
    { tx_type: 'transfer', to_account_id: 'cc', amount: 30, happened_at: '2026-01-03T12:00:00' },
    { tx_type: 'expense', account_id: 'cc', amount: 100, happened_at: '2025-12-20T12:00:00' },
  ]
  await cache.read(['card-activity','token',+new Date(2025,0,1)],new Date(),async () =>
    ({ transactions, total:2, truncated:false })).promise
  vi.mocked(fetchAccountTransactionsSince).mockClear()
  expect((await monthlyCard('token',card,new Date(2026,0,28),false,cache))?.amount).toBe(70)
  expect(fetchAccountTransactionsSince).not.toHaveBeenCalled()
})
