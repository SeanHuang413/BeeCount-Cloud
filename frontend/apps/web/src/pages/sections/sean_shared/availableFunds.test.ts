import { expect, it } from 'vitest'
import type { SeanTermData, WorkspaceAccount } from '@beecount/api-client'
import { availableFunds } from './availableFunds'

const rows = [
  { id: 'bank', currency: 'CNY', balance: 1000, account_type: null },
  { id: 'fund', currency: 'CNY', balance: 400, account_type: 'investment' },
] as WorkspaceAccount[]
const terms = {
  items: [{ account_id: 'bank', status: 'active' }],
  accounts: [{ id: 'bank', currency: 'CNY', balance: 1000, cash_balance: 700, term_principal: 300 }],
} as SeanTermData

it('uses remaining bank cash without changing the official account or adding holdings', () => {
  const cash = availableFunds(rows, terms)
  expect(cash[0]).toMatchObject({ balance: 700, account_type: 'bank_card' })
  expect(rows[0].balance).toBe(1000)
  expect(cash[1]).toBe(rows[1])
  expect(availableFunds(rows, { ...terms, items: [] })[0]).toBe(rows[0])
})

it('rejects stale or mismatched allocations but skips excluded balances', () => {
  expect(() => availableFunds([{ ...rows[0], balance: 500 }], terms)).toThrow()
  expect(() => availableFunds([{ ...rows[0], currency: 'USD' }], terms)).toThrow()
  const excluded = { ...rows[0], exclude_from_total: true }
  expect(availableFunds([excluded], { ...terms, accounts: [] })[0]).toBe(excluded)
})
