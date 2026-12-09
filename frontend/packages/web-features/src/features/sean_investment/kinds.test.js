import { describe, expect, it } from 'vitest'
import { kindName, kindOptions } from './kinds'
import { filterInvestments } from './filters'

describe('custom investment kinds', () => {
  it('retains built-ins and lists saved custom kinds once', () => {
    const options = kindOptions([{ kind: '黄金' }, { kind: 'stock' }, { kind: '黄金' }, { kind: '理财' }])
    expect(options.slice(0, 5).map(([key]) => key)).toEqual(['stock', 'etf', 'fund', 'bond', 'other'])
    expect(options.filter(([key]) => key === '黄金')).toEqual([['黄金', '黄金']])
    expect(kindName('stock')).toBe('股票')
    expect(kindName('黄金')).toBe('黄金')
    expect(kindName('constructor')).toBe('constructor')
  })
  it('filters custom kinds, including a name equal to the former all-types sentinel', () => {
    const rows = [{ kind: '黄金', label: '', account_link_id: 'a' }, { kind: 'all', label: '', account_link_id: 'a' }]
    expect(filterInvestments(rows, 'all', 'all', '黄金')).toEqual([rows[0]])
    expect(filterInvestments(rows, 'all', 'all', 'all')).toEqual([rows[1]])
    expect(filterInvestments(rows, 'all', 'all', null)).toEqual(rows)
  })
})
