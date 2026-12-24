import { describe, expect, it } from 'vitest'
import { filterInvestments, matchHoldings } from './filters'

describe('investment filters', () => {
  const rows = [
    { id: 'a', account_link_id: 'one', label: '养老', kind: 'stock' },
    { id: 'b', account_link_id: 'one', label: '养老', kind: 'etf' },
    { id: 'c', account_link_id: 'two', label: '养老', kind: 'stock' },
    { id: 'd', account_link_id: 'one', label: '', kind: 'fund' },
  ]
  it('combines account, label and investment kind', () => {
    expect(filterInvestments(rows, 'one', 'label:养老', 'stock').map(row => row.id)).toEqual(['a'])
    expect(filterInvestments(rows, 'all', 'all', 'stock').map(row => row.id)).toEqual(['a', 'c'])
    expect(filterInvestments(rows, 'all', 'unclassified', null).map(row => row.id)).toEqual(['d'])
    expect(filterInvestments(rows, 'two', 'label:养老', 'fund')).toEqual([])
    expect(filterInvestments(rows, 'all', 'all', null)).toEqual(rows)
  })
})

describe('holding search and status', () => {
  const rows = [
    { name: '指数', code: 'ETF01', quantity: 10, market_value: 0 },
    { name: '指数二号', quantity: 1, market_value: null },
    { name: '备用', quantity: 0, market_value: null },
  ]
  it('matches codes and names together with status', () => {
    expect(matchHoldings(rows, ' etf01 ', 'held')).toEqual([rows[0]])
    expect(matchHoldings(rows, '指数', 'held')).toEqual(rows.slice(0, 2))
  })
  it('distinguishes missing, zero and empty', () => {
    expect(matchHoldings(rows, '', 'unpriced')).toEqual([rows[1]])
    expect(matchHoldings(rows, '', 'empty')).toEqual([rows[2]])
    expect(matchHoldings(rows, '', 'all')).toEqual(rows)
  })
})
