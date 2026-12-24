import { expect, it } from 'vitest'
import { accountRows, maturityRows, share } from './summaryRows'
import { maturityDistribution } from './reports'

it('orders deposits first, filters banks, aggregates by currency and keeps negative balances', () => {
  const accounts = [
    { bank_name: 'A', currency: 'CNY', balance: -5, term_principal: 0, cash_balance: -5 },
    { bank_name: 'A', currency: 'CNY', balance: 100, term_principal: 25, cash_balance: 75 },
    { bank_name: 'B', currency: 'USD', balance: 10, term_principal: 0, cash_balance: null },
  ]
  const { rows, totals } = accountRows(accounts, 'all', false)
  expect(rows[0]).toBe(accounts[1])
  expect(accounts[0].balance).toBe(-5)
  expect(totals).toEqual([
    { currency: 'CNY', balance: 95, term_principal: 25, cash_balance: 70 },
    { currency: 'USD', balance: 10, term_principal: 0, cash_balance: null },
  ])
  expect(accountRows(accounts, 'A', true).rows).toEqual([accounts[1]])
  expect(accountRows(accounts, 'all', true).rows).toContain(accounts[2])
  expect(share(25, 95)).toBe('26.32%')
  expect(share(70, 95)).toBe('73.68%')
  expect(share(3032, 20206.55)).toBe('15.01%')
  expect(share(17174.55, 20206.55)).toBe('84.99%')
  expect(share(-1, 100)).toBe('-1.00%')
  expect(share(25, 0)).toBe('—')
  expect(share(0, -5)).toBe('—')
  expect(share(101, 100)).toBe('101.00%')
})

it('keeps monthly shares and totals stable across empty months and excludes other currencies and overdue items', () => {
  const row = { currency: 'CNY', status: 'active', maturity_date: '2026-12-24', principal: 0.1, expected_interest: 0.01 }
  const [group] = maturityDistribution([row, { ...row, principal: 0.2, maturity_date: '2027-11-30', expected_interest: null },
    { ...row, currency: 'USD' }, { ...row, maturity_date: '2026-12-01' }, { ...row, maturity_date: '2027-12-01' }], '2026-12-23')
  const compact = maturityRows(group.months, false)
  const all = maturityRows(group.months, true)
  expect(compact.rows.map(m => m.month)).toEqual(['2026-12', '2027-11'])
  expect(all.rows).toHaveLength(12)
  expect(compact.total).toEqual(all.total)
  expect(compact.total).toMatchObject({ principal: 0.3, count: 2, unconfirmed: 1, interest: 0.01 })
  expect(share(compact.rows[0].principal, compact.total.principal)).toBe('33.33%')
})
