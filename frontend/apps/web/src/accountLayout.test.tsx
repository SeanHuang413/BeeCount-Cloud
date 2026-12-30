import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from '@beecount/api-client'
import { loadPlans, loadStatements } from './pages/sections/sean_workspace/accountPayments'
import type { WorkspaceAccount } from '@beecount/api-client'
import { LocaleProvider } from '@beecount/ui'
import { AccountsPanel, AccountPayments, accountDefaults, DebtRatio } from '@beecount/web-features'
import { dictionaries } from './i18n'

function render(count: number | null, canManage = true) {
  const row = { id: 'a', name: 'Test Bank', account_type: 'credit_card', balance: -1234.56,
    currency: 'USD', tx_count: count, card_last_four: '6628', payment_due_day: 25,
    exclude_from_total: true } as WorkspaceAccount
  return renderToStaticMarkup(<LocaleProvider dictionaries={dictionaries}>
    <AccountsPanel rows={[row]} hideCurrencyCards canManage={canManage} form={accountDefaults()}
      onFormChange={() => {}} onEdit={() => {}} onReset={() => {}} onSave={() => false} />
    <DebtRatio assets={0} liabilities={100} />
  </LocaleProvider>)
}

describe('compact accounts', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('reuses official statement rows and deducts payments only after billing', async () => {
    const account = { id: 'card', account_type: 'credit_card', currency: 'CNY',
      balance: -700, billing_day: 10, payment_due_day: 25 } as WorkspaceAccount
    const items = [
      { id: 'a', tx_type: 'expense', account_id: 'card', amount: 850, happened_at: '2026-12-02T12:00:00' },
      { id: 'b', tx_type: 'transfer', from_account_id: 'bank', to_account_id: 'card', amount: 250, happened_at: '2026-12-11T12:00:00' },
      { id: 'c', tx_type: 'expense', account_id: 'card', amount: 100, happened_at: '2026-12-12T12:00:00' },
    ] as api.WorkspaceTransaction[]
    const fetch = vi.spyOn(api, 'fetchWorkspaceTransactions').mockResolvedValue({ items, total: items.length } as Awaited<ReturnType<typeof api.fetchWorkspaceTransactions>>)
    const data = await loadStatements('token', [account], new Date(2026, 11, 20))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(data.statements.card.statementDue).toBe(850)
    expect(data.payments.get('card')).toEqual({ paid: 250, due: 600 })
  })

  it('keeps the saved loan date and treats failed history as unknown', async () => {
    vi.spyOn(api, 'readCardPlans').mockResolvedValue([{ account: 'a', currency: 'CNY', mode: 'loan',
      due_day: 31, plans: [{ method: 'fixed', basis: 'payment', principal: 0, value: 300000,
        upfront: 0, start: '2026-11', terms: 5, paid: 2 }] }] as api.CardSettings[])
    const fetch = vi.spyOn(api, 'fetchWorkspaceTransactions').mockResolvedValue({
      items: [{ id: '1', tx_type: 'transfer', to_account_id: 'a', amount: 2990, happened_at: '2027-01-30T12:00:00' }],
      total: 1,
    } as Awaited<ReturnType<typeof api.fetchWorkspaceTransactions>>)
    const account = { id: 'a', account_type: 'loan', currency: 'CNY', balance: -9000 } as WorkspaceAccount
    const load = () => loadPlans('token', [account], () => true, new Date(2027, 0, 31, 12))
    expect((await load()).get('a')).toMatchObject({ day: 31, due: 10, paid: 2990 })
    fetch.mockRejectedValue(new Error('offline'))
    expect((await load()).get('a')?.due).toBeNull()
  })
  it('defaults to the searchable list and preserves exact signed amounts and transaction counts', () => {
    const html = render(128)
    expect(html).toContain('type="search"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('6628')
    expect(html).toContain('-$1,234.56')
    expect(html).toContain('128 ')
    expect(html).toContain(' · USD')
    expect(html).toContain('aria-haspopup="menu"')
    expect(html).toContain('—')
  })

  it('distinguishes missing counts from zero and hides management actions for viewers', () => {
    expect(render(0)).toContain(' · USD')
    const html = render(null, false)
    expect(html).not.toContain(' · USD')
    expect(html).not.toContain('aria-haspopup="menu"')
  })

  it('shows the configured loan date and outstanding installment separately from the balance', () => {
    const row = { id: 'loan', name: 'Home', account_type: 'loan', balance: -80000,
      currency: 'CNY' } as WorkspaceAccount
    const plans = new Map([['loan', { loan: true, day: 25, date: new Date(2026, 11, 25),
      due: 0.1, paid: 599.9, progress: [{ name: 'Mortgage', paid: 2, terms: 30 }] }]])
    const html = renderToStaticMarkup(<LocaleProvider dictionaries={dictionaries}>
      <AccountPayments.Provider value={{ plans }}>
        <AccountsPanel rows={[row]} hideCurrencyCards canManage form={accountDefaults()}
          onFormChange={() => {}} onEdit={() => {}} onReset={() => {}} onSave={() => false} />
      </AccountPayments.Provider>
    </LocaleProvider>)
    expect(html).toContain('-¥80,000.00')
    expect(html.split('<details')[0]).toContain('¥0.10')
    expect(html.split('<details')[1]).toContain('¥600.00')
    expect(html).toContain('¥599.90')
    expect(html).toContain('2/30')
    expect(html).not.toContain('<details open')
  })
})
