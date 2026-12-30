import { expect, it, vi } from 'vitest'
import { dashboardPeriod, type DashboardExtras } from '@beecount/web-features'
import { dashboardExtras } from './dashboardExtras'
import { fetchWorkspaceAccounts, fetchInvestments, fetchBalanceSheets, fetchSeanTermDeposits } from '@beecount/api-client'

vi.mock('../../../lib/creditStatementLoader', () => ({
  fetchAccountTransactionsSince: async (_token: string, id: string) => ({ truncated: false, items: [
    { id: 'purchase', account_id: id, tx_type: 'expense', happened_at: '2026-06-19T12:00:00', amount: 600 },
    { id: 'paid', to_account_id: id, tx_type: 'transfer', happened_at: '2026-07-02T12:00:00',
      amount: id === 'settled' ? 600 : 500 },
  ] }),
}))

vi.mock('@beecount/api-client', async importOriginal => ({
  ...await importOriginal<typeof import('@beecount/api-client')>(),
  fetchReadBudgets: async () => [100, 100, 0, 100, 50, 60].map((amount, id) => ({
    id, amount, enabled: true, period: id === 4 ? 'weekly' : 'monthly', start_day: id === 5 ? 2 : 1,
  })),
  fetchReadBudgetUsage: async () => ({ items: [0, 125, 10].map((used, budget_id) => ({ used, budget_id })) }),
  fetchWorkspaceAccounts: vi.fn(),
  readCardPlans: async () => [
    { account: 'manual', mode: 'manual', currency: 'CNY', month: '2026-07', ordinary: 8000, plans: [] },
    { account: 'mixed', mode: 'mixed', currency: 'CNY', month: '2026-07',
      plans: [{ method: 'fixed', basis: 'payment', value: 9000, terms: 3, paid: 0,
        start: '2026-06', principal: 0, upfront: 0 }] },
    { account: 'loan', currency: 'CNY', due_day: 20, mode: 'loan',
    plans: [{ method: 'fixed', basis: 'payment', value: 300000, terms: 12, paid: 6,
      start: '2026-01', principal: 0, upfront: 0 }] }],
  fetchWorkspaceTransactions: async () => ({ total: 1, items: [{ id: 'rebate', tx_type: 'income',
    account_id: 'loan', amount: 10, happened_at: '2026-07-10T12:00:00' }] }),
  fetchBalanceSheets: vi.fn(async () => ({ month: '2026-07', timezone: 'Asia/Shanghai', rows: [] })),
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
  expect(fetchBalanceSheets).toHaveBeenCalledTimes(1)
  expect(fetchSeanTermDeposits).not.toHaveBeenCalled()
  expect(fetchInvestments).not.toHaveBeenCalled()
  await dashboardExtras('token', 'ledger', 'CNY', 'CNY', period, () => true, hidden, () => {}, 'overview')
  expect(fetchBalanceSheets).toHaveBeenCalledTimes(1)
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

it('uses saved sheets for historical assets without reading current accounts', async () => {
  vi.clearAllMocks()
  const july = dashboardPeriod('2026-07', false, new Date(2026, 11, 29), true)
  vi.mocked(fetchBalanceSheets).mockResolvedValueOnce({
    month: '2026-12', timezone: 'Asia/Shanghai', stale: ['2026-07'],
    rows: [{ month: '2026-07', source: 'fill', currency: 'CNY', accounts: [], warnings: [],
      timezone: 'Asia/Shanghai', archived_at: '2026-12-01', observed_at: '2026-12-01',
      values: { assets: 1200, debt: 300, net: 900, ratio: 25, term: 0, investment: 0, liquid: 0, other: 1200 } }],
  })
  const states: DashboardExtras[] = []
  await dashboardExtras('token', 'ledger', 'CNY', 'CNY', july, () => true, [], x => states.push(x), 'dashboard')
  const latest = states[states.length - 1]
  expect(latest.point).toEqual({ bucket: '2026-07', assets: 1200, liabilities: -300, net_worth: 900 })
  expect(latest.assetSource).toBe('历史补齐')
  expect(latest.warnings.join()).toContain('流水已变化')
  expect(fetchWorkspaceAccounts).not.toHaveBeenCalled()
})

it('uses the same loan repayment for the dashboard and overview without counting debt twice', async () => {
  for (const view of ['dashboard', 'overview'] as const) {
    vi.mocked(fetchWorkspaceAccounts).mockResolvedValueOnce([{ id: 'loan', name: '房贷',
      account_type: 'loan', currency: 'CNY', balance: -18000 }] as Awaited<ReturnType<typeof fetchWorkspaceAccounts>>)
    const states: DashboardExtras[] = []
    await dashboardExtras('token', 'ledger', 'CNY', 'CNY', period, () => true,
      ['预算'], state => states.push(state), view)
    const data = states[states.length - 1]
    expect(data.reminders).toHaveLength(1)
    expect(data.reminders[0]).toContain('2026-07-20 · 房贷 · 贷款待还')
    if (view === 'overview') expect(data.cards).toEqual([{ currency: 'CNY', amount: 2990 }])
    else expect(data.point?.net_worth).toBe(-18000)
  }
})

it('orders current loan, ordinary, manual and installment bills and omits paid cards', async () => {
  const card = { account_type: 'credit_card', currency: 'CNY', billing_day: 25, payment_due_day: 5, tx_count: 2 }
  vi.mocked(fetchWorkspaceAccounts).mockResolvedValueOnce([
    { id: 'loan', name: '房贷', account_type: 'loan', currency: 'CNY', balance: -18000 },
    { ...card, id: 'settled', name: '结清', balance: 0 },
    { ...card, id: 'manual', name: '手动', payment_due_day: 8, balance: -300 },
    { ...card, id: 'mixed', name: '分期', payment_due_day: 12, balance: -900 },
    { ...card, id: 'cc', name: '普通', balance: -100 },
  ] as Awaited<ReturnType<typeof fetchWorkspaceAccounts>>)
  const states: DashboardExtras[] = []
  await dashboardExtras('token', 'ledger', 'CNY', 'CNY', period, () => true, [], data => states.push(data), 'dashboard')
  const data = states[states.length - 1]
  expect(data.repayments?.map(r => [r.id, r.amount])).toEqual([
    ['cc', 100], ['manual', 80], ['mixed', 90], ['loan', 2990],
  ])
})
