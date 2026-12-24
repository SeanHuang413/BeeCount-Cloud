import { expect, it, vi } from 'vitest'
import { dashboardPeriod, type DashboardExtras } from '@beecount/web-features'
import { dashboardExtras } from './dashboardExtras'
import { fetchWorkspaceAccounts, fetchInvestments, fetchNetWorthHistory, fetchSeanTermDeposits } from '@beecount/api-client'

vi.mock('@beecount/api-client', async importOriginal => ({
  ...await importOriginal<typeof import('@beecount/api-client')>(),
  fetchReadBudgets: async () => [100, 100, 0, 100, 50, 60].map((amount, id) => ({
    id, amount, enabled: true, period: id === 4 ? 'weekly' : 'monthly', start_day: id === 5 ? 2 : 1,
  })),
  fetchReadBudgetUsage: async () => ({ items: [0, 125, 10].map((used, budget_id) => ({ used, budget_id })) }),
  fetchWorkspaceAccounts: vi.fn(),
  fetchNetWorthHistory: vi.fn(async () => ({ series: [] })),
  fetchInvestments: vi.fn(),
  fetchSeanTermEvents: async (_token: string, id: string) => [{
    action: id === 'renew' ? 'renew' : 'early_withdraw',
    payload: { before: { id }, after: { start_date: '2025-12-31' }, interest_date: '2025-12-10' },
  }],
  fetchRecurringRules: async () => ({ items: [] }),
  fetchSeanTermDeposits: vi.fn(async () => ({ items: [] })),
}))

const period = dashboardPeriod('2026-07', false, new Date(2026, 6, 16), true)
const hidden = ['本月资金提醒', '信用卡', '预算']

it('shows uncapped budget usage and distinguishes zero spending from missing data', async () => {
  vi.mocked(fetchWorkspaceAccounts).mockResolvedValueOnce([])
  const states: DashboardExtras[] = []
  await dashboardExtras('token', 'ledger', 'CNY', 'CNY', period, () => true,
    ['本月资金提醒', '信用卡'], state => states.push(state), 'overview')
  expect(states[states.length - 1].budgets?.map(row => row.used)).toEqual([0, 125, 10, undefined])
})

it('publishes deposits despite pending accounts, then ignores an obsolete scope', async () => {
  let valid = true
  let release!: () => void
  vi.mocked(fetchWorkspaceAccounts).mockImplementationOnce(() => new Promise(resolve => {
    release = () => resolve([])
  }))
  const states: DashboardExtras[] = []
  const task = dashboardExtras('token', 'ledger', 'CNY', 'CNY', period, () => valid, hidden, state => states.push(state), 'overview')
  await vi.waitFor(() => {
    const latest = states[states.length - 1]
    expect(latest.terms).toEqual([])
    expect(latest.pending).toContain('个人资产')
  })
  const count = states.length
  valid = false
  release()
  await task
  expect(states).toHaveLength(count)
})

it('keeps other modules usable when accounts fail', async () => {
  vi.mocked(fetchWorkspaceAccounts).mockRejectedValueOnce(new Error('offline'))
  const states: DashboardExtras[] = []
  await dashboardExtras('token', 'ledger', 'CNY', 'CNY', period, () => true, [...hidden, '投资'], state => states.push(state), 'overview')
  const latest = states[states.length - 1]
  expect(latest.pending).toEqual([])
  expect(latest.terms).toEqual([])
  expect(latest.point).toBeUndefined()
  expect(latest.warnings).toContain('个人资产读取失败')
})

it('separates current overview requests from annual dashboard history', async () => {
  vi.clearAllMocks()
  vi.mocked(fetchWorkspaceAccounts).mockResolvedValue([])
  const annual = dashboardPeriod('2025-12', true, new Date(2026, 6, 16), true)
  await dashboardExtras('token', 'ledger', 'CNY', 'CNY', annual, () => true, [], () => {}, 'dashboard')
  expect(fetchNetWorthHistory).toHaveBeenCalledTimes(1)
  expect(fetchSeanTermDeposits).not.toHaveBeenCalled()
  expect(fetchInvestments).not.toHaveBeenCalled()
  await dashboardExtras('token', 'ledger', 'CNY', 'CNY', period, () => true, hidden, () => {}, 'overview')
  expect(fetchNetWorthHistory).toHaveBeenCalledTimes(1)
  expect(fetchSeanTermDeposits).toHaveBeenCalledTimes(1)
  expect(fetchInvestments).not.toHaveBeenCalled()
})

it('only includes active deposits maturing in the current calendar month', async () => {
  vi.mocked(fetchWorkspaceAccounts).mockResolvedValueOnce([])
  const items = ['2026-06-30', '2026-07-01', '2026-07-31', '2026-08-01'].map(maturity_date => ({
    maturity_date, bank_name: '银行', title: '存单', status: 'active', start_date: '2025-01-01', principal: 10, currency: 'CNY',
  }))
  vi.mocked(fetchSeanTermDeposits).mockResolvedValueOnce({ items } as Awaited<ReturnType<typeof fetchSeanTermDeposits>>)
  const states: DashboardExtras[] = []
  await dashboardExtras('token', 'ledger', 'CNY', 'CNY', period, () => true, ['预算'], data => states.push(data), 'overview')
  const result = states[states.length - 1]
  expect(result.terms).toHaveLength(2)
  expect(result.reminders.map(line => line.slice(0, 10))).toEqual(['2026-07-01', '2026-07-31'])
})

it('counts historical renewals but excludes early withdrawals and next-month maturities', async () => {
  vi.mocked(fetchWorkspaceAccounts).mockResolvedValueOnce([])
  const items = ['renew', 'early', 'next'].map(id => ({
    id, start_date: '2025-01-01', maturity_date: id === 'next' ? '2026-01-01' : '2025-12-31',
    status: id === 'renew' ? 'renewed' : 'early_withdrawn', principal: 100, currency: 'CNY',
  }))
  vi.mocked(fetchSeanTermDeposits).mockResolvedValueOnce({ items } as Awaited<ReturnType<typeof fetchSeanTermDeposits>>)
  const states: DashboardExtras[] = []
  const december = dashboardPeriod('2025-12', false, new Date(2026, 0, 1), true)
  await dashboardExtras('token', 'ledger', 'CNY', 'CNY', december, () => true, [], data => states.push(data), 'overview')
  const result = states[states.length - 1]
  expect(result.terms).toEqual([{ currency: 'CNY', amount: 100 }])
  expect(result.reminders).toEqual([])
  expect(result.budgets).toBeUndefined()
})
