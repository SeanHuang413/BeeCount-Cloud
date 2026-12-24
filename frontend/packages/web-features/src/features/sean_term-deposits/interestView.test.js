import { expect, it } from 'vitest'
import { interestView } from './interestView'

const row = { bank_name: 'A', account_name: 'A1', label_id: 'L', currency: 'CNY', date: '2026-03-03', amount: 0.1, status: 'matched' }

it('separates currencies, groups accounts by bank and name and orders by credited amount', () => {
  const result = interestView([row, { ...row, amount: 0.2, status: 'manual' },
    { ...row, amount: 20, account_name: 'A2' }, { ...row, currency: 'USD' }], '2026', 'all', 'all')
  const [cny, usd] = result.groups
  expect(cny.total).toBe(20.3)
  expect(cny.banks.map(b => b.total)).toEqual([20, 0.3])
  expect(cny.months).toHaveLength(12)
  expect(cny.months[2]).toMatchObject({ matched: 20.1, manual: 0.2, total: 20.3 })
  expect(cny.months[0].total).toBe(0)
  expect(usd.total).toBe(0.1)
})

it('keeps undated and disputed records out of totals and applies bank, label and year filters', () => {
  const entries = [row, { ...row, date: null, status: 'manual' },
    ...['modified', 'deleted', 'unavailable'].map(status => ({ ...row, status })),
    { ...row, date: '2025-03-01' }, { ...row, bank_name: 'B' }, { ...row, label_id: null }]
  const result = interestView(entries, '2026', 'A', 'L')
  expect(result.groups[0].total).toBe(0.1)
  expect(result.review).toHaveLength(3)
  expect(result.undated).toHaveLength(1)
  expect(interestView(entries, 'all', 'A', 'L').groups[0].months[2].items).toHaveLength(2)
  expect(interestView(entries, 'all', 'A', 'unclassified').groups[0].items).toHaveLength(1)
})
