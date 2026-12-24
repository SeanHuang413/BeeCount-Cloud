import { describe, expect, it } from 'vitest'
import { benefitSummary, parseCents } from './summary'

describe('benefits', () => {
  it('uses only explicit official types, includes hidden accounts and keeps currencies separate', () => {
    const result = benefitSummary([
      { account_type: 'insurance', balance: 10.11, currency: 'CNY' },
      { account_type: 'social_fund', balance: 0.09, currency: 'CNY', hidden: true },
      { account_type: 'insurance', balance: 16.12, currency: 'USD' },
      { account_type: 'cash', name: '医保', balance: 2000, currency: 'CNY' },
    ])
    expect(result.totals).toEqual([['CNY', 1020], ['USD', 1612]])
    expect(result.accounts).toHaveLength(3)
  })
  it('parses exact minor units without silently rounding user input', () => {
    expect(parseCents('1.01')).toBe(101)
    expect(parseCents('100.2')).toBe(10020)
    for (const invalid of ['1e3', '0.001', '-2', '0', '']) expect(parseCents(invalid)).toBe(0)
  })
})
