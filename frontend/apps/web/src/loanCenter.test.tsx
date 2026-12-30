import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { WorkspaceAccount } from '@beecount/api-client'
import { SeanCreditCardsPanel } from '@beecount/web-features'

it('shows a loan-only workspace with the saved plan but no card-only metrics', () => {
  const now = new Date(2026, 11, 20)
  const account = { id: 'a', account_type: 'loan', name: '家庭房贷', balance: -2000,
    currency: 'CNY', credit_limit: 3000, billing_day: 2 } as WorkspaceAccount
  const html = renderToStaticMarkup(<SeanCreditCardsPanel accounts={[account]} now={now} from={now}
    rows={[]} total={0} save={async () => {}} repayments={new Map([['a', { start: 0, rows: [] }]])}
    plans={[{ account: 'a', revision: '1', currency: 'CNY', mode: 'loan', month: '2026-12',
      ordinary: null, due_day: 25, plans: [{ name: '住房贷款', method: 'equal', basis: 'rate',
        start: '2026-11', terms: 3, paid: 1, value: 0, principal: 300000, upfront: 0,
        low: null, high: null }] }]} />)
  for (const label of ['全部', '信用卡', '贷款', '家庭房贷', '住房贷款', '已还 1/3', '计划剩余本金 2,000.00', '还款日 25 日']) {
    expect(html).toContain(label)
  }
  for (const label of ['近 12 个月消费', '账单日 2 日', '额度 3,000.00', '未设信用额度']) {
    expect(html).not.toContain(label)
  }
})
