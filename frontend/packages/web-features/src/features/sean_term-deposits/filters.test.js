import { describe, expect, it } from 'vitest'
import { availableTerms, filterTerms, termName } from './filters'

const items = [
  { id: 'a', bank_name: '招商银行', label_id: 'savings', term_months: 12, days_remaining: 3 },
  { id: 'b', bank_name: '招商银行', label_id: null, term_months: 6, days_remaining: 12 },
  { id: 'c', bank_name: '建设银行', label_id: 'savings', term_months: 12, days_remaining: 30 },
  { id: 'd', bank_name: '招商银行', label_id: 'savings', term_months: 24, status: 'renewed' },
]

describe('term deposit filters', () => {
  it('lists only recorded terms, sorted without duplicates, including history', () => {
    expect(availableTerms(items)).toEqual([6, 12, 24])
    expect(availableTerms([])).toEqual([])
    expect([3, 6, 12, 24, 36, 60, 18].map(termName)).toEqual(['3 个月', '6 个月', '1 年', '2 年', '3 年', '5 年', '18 个月'])
  })
  it('combines bank, label and original term rather than days remaining', () => {
    expect(filterTerms(items, '招商银行', 'savings', '12').map(row => row.id)).toEqual(['a'])
    expect(filterTerms(items, 'all', 'all', '12').map(row => row.id)).toEqual(['a', 'c'])
    expect(filterTerms(items, 'all', 'unclassified', 'all').map(row => row.id)).toEqual(['b'])
    expect(filterTerms(items, '建设银行', 'savings', '6')).toEqual([])
    expect(filterTerms(items, 'all', 'all', 'all')).toEqual(items)
    expect(filterTerms(items, '招商银行', 'savings', '24').map(row => row.id)).toEqual(['d'])
  })
})
