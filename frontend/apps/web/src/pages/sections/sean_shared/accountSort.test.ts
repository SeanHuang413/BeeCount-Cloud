import { describe, expect, it } from 'vitest'
import type { WorkspaceTransaction } from '@beecount/api-client'
import { compareAccounts, rankAccounts } from '../../../../../../packages/web-features/src/features/sean_credit-cards/accountSort'
import type { AnalyzedCard } from '../../../../../../packages/web-features/src/features/sean_credit-cards/analysis'

const now = new Date(2026, 11, 20, 12)
function card(id: string, day: number, due: number | null, loan = false) {
  return {
    account: { id, billing_day: 10, payment_due_day: day, currency: 'CNY' },
    due, date: new Date(2027, 0, day),
    statement: { cycle: { statementDate: new Date(2026, 11, 10), endExclusive: new Date(2026, 11, 10) } },
    settings: loan ? { mode: 'loan' } : undefined,
  } as AnalyzedCard
}
function tx(id: string, account_id: string, fields: Partial<WorkspaceTransaction> = {}) {
  return { id, account_id, ledger_id: 'l', amount: 1, happened_at: now.toISOString(), tx_type: 'expense', ...fields } as WorkspaceTransaction
}

describe('shared account ranking', () => {
  it('orders unpaid overdue, seven-day and active cards while skipping settled and unknown bills', () => {
    const cards = [card('paid', 12, 0), card('unknown', 15, null), card('active', 28, 30),
      card('soon', 27, 10), card('late', 19, 10)]
    const ranks = rankAccounts([tx('1', 'active')], cards, now)
    const result = cards.map(c => c.account).sort((a,b) => compareAccounts(a,b,'smart',ranks))
    expect(result.map(a => a.id)).toEqual(['late','soon','active','paid','unknown'])
  })

  it('counts each transfer once per savings account and excludes card payments, refunds and loans', () => {
    const cards = [card('c', 25, 0), card('loan', 25, 0, true)]
    const transfer = tx('1','s',{ tx_type:'transfer', from_account_id:'s', to_account_id:'c' })
    const ranks = rankAccounts([transfer, transfer, tx('2','s',{tx_type:'income'}),
      tx('3','s',{tx_type:'income',category_name:'退款'}), tx('4','loan'), tx('5','c'),
      tx('6','s',{tx_type:'transfer',to_account_id:'b'}), tx('7','c',{tx_type:'income'})], cards, now)
    expect(['s','b','loan','c'].map(id => ranks.get(id)?.count)).toEqual([3,1,0,1])
  })

  it('does not prioritize an ordinary statement paid after issue or double count a transfer', () => {
    const cards = [card('paid', 15, 0), card('partial', 15, 4), card('active', 28, 10)]
    const payment = tx('p','s',{ tx_type:'transfer', to_account_id:'partial', amount: 6 })
    const ranks = rankAccounts([payment,payment,tx('q','s',{tx_type:'transfer',to_account_id:'paid',amount:10}),
      tx('a','active')], cards, now)
    expect(cards.map(c => c.account).sort((a,b) => compareAccounts(a,b,'smart',ranks)).map(a => a.id))
      .toEqual(['partial','active','paid'])
    expect(ranks.get('paid')?.due).toBe(0)
    expect(ranks.get('partial')?.due).toBe(4)
  })

  it('includes the first local day, excludes future rows and breaks ties by recency', () => {
    const at = (offset: number) => new Date(2026,11,20 + offset).toISOString()
    const ranks = rankAccounts([tx('1','a',{happened_at:at(-89)}),tx('2','a',{happened_at:at(-90)}),
      tx('3','b'), tx('4','a',{happened_at:at(1)})], [], now)
    expect(ranks.get('a')?.count).toBe(1)
    expect(compareAccounts(card('a',1,0).account,card('b',1,0).account,'activity',ranks)).toBeGreaterThan(0)
  })
})
