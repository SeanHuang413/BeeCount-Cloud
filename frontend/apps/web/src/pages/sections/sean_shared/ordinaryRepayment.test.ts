import { expect, it } from 'vitest'
import type { WorkspaceAccount, WorkspaceTransaction as Tx } from '@beecount/api-client'
import { analyzeCards, summarize } from '../../../../../../packages/web-features/src/features/sean_credit-cards/analysis'

function payment(id: string, day: number, amount: number, fields: Partial<Tx> = {}) {
  return { id, ledger_id: 'a', tx_type: 'transfer', from_account_id: 'bank', to_account_id: 'c',
    amount, happened_at: new Date(2026, 2, day).toISOString(), ...fields } as Tx
}
function analyze(rows: Tx[], balance: number, current = false) {
  const account = { id: 'c', balance, initial_balance: -600, tx_count: rows.length,
    billing_day: 10, payment_due_day: 25, billing_day_rule: current ? 'current_cycle' : 'next_cycle' } as WorkspaceAccount
  return analyzeCards({ accounts: [account], rows, total: rows.length,
    from: new Date(2025, 3, 1), now: new Date(2026, 2, 20) })[0]
}

it('uses the billing rule and only credits post-statement transfers once', () => {
  const rows = [payment('a', 9, 50), payment('b', 10, 100), payment('c', 11, 20)]
  for (const current of [true, false]) {
    const card = analyze(rows, -430, current)
    expect(card.statement?.statementDue).toBe(current ? 450 : 550)
    expect(card.ordinary).toEqual({ paid: current ? 20 : 120, due: 430 })
    expect(summarize([card])).toMatchObject({ due: 430, week: 430, month: 430 })
  }
})

it('credits income and excludes unbilled spending, duplicate, self and future transfers', () => {
  const paid = payment('a', 12, 200, { last_change_id: 2 })
  const card = analyze([paid, paid, payment('a', 12, 150, { last_change_id: 1 }),
    payment('a', 12, 30, { ledger_id: 'b' }), payment('future', 22, 100),
    payment('self', 13, 100, { from_account_id: 'c' }),
    { ...paid, id: 'i', tx_type: 'income', account_id: 'c', from_account_id: null, to_account_id: null, amount: 10 },
    { ...paid, id: 'e', tx_type: 'expense', account_id: 'c', from_account_id: null, to_account_id: null, amount: 80 }
  ], -340)
  expect(card.statement?.statementDue).toBe(600)
  expect(card.ordinary).toEqual({ paid: 240, due: 360 })
})

it('settles the final ten cents only when the discount is posted', () => {
  const transfer = payment('p', 12, 599.90)
  const discount = payment('d', 12, 0.10, {
    tx_type: 'income', account_id: 'c', from_account_id: null, to_account_id: null,
  })
  expect(analyze([transfer], -0.10).due).toBe(0.10)
  expect(analyze([transfer, discount], 0).ordinary).toEqual({ paid: 600, due: 0 })
})

it('caps overpayments and removes settled bills from reminders', () => {
  const card = analyze([payment('p', 12, 610)], 10)
  expect(card.ordinary).toEqual({ paid: 600, due: 0 })
  expect(summarize([card])).toMatchObject({ due: 0, week: 0, month: 0, scheduled: [] })
})
