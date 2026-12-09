import { describe, expect, it } from 'vitest'
import { filterInvestments } from './filters'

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
