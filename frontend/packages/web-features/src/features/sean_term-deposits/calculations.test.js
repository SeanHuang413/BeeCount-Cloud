import { describe, expect, it } from 'vitest'
import { availablePrincipal, estimatedInterest, exceedsPrincipal, needsBankInterest, renewalPrincipal, summarizeTerms, termMaturity } from './calculations'

describe('term deposits without double-counting account balances', () => {
  it('handles year-end, leap days and month-end maturities', () => {
    expect(termMaturity('2026-01-31', 3)).toBe('2026-04-30')
    expect(termMaturity('2024-02-29', 12)).toBe('2025-02-28')
    expect(termMaturity('2026-12-03', 24)).toBe('2028-12-03')
  })
  it('calculates simple estimates and rollover principal separately from bank balance', () => {
    expect(estimatedInterest(10000, 1.5, 12)).toBe(150)
    expect(estimatedInterest(10000, 1.5, 3)).toBe(37.5)
    expect(renewalPrincipal(10000, 150, 5000)).toBe(15150)
  })
  it('never adds expired principal twice or mixes currencies', () => {
    const rows = [{ status: 'renewed', currency: 'CNY', principal: 10000, expected_interest: 150 }, { status: 'active', currency: 'CNY', principal: 15150, expected_interest: 200 }, { status: 'active', currency: 'USD', principal: 500, expected_interest: 5 }]
    expect(summarizeTerms(rows).map(row => [row.currency, row.principal])).toEqual([['CNY', 15150], ['USD', 500]])
  })
  it('compares principal in cents and supports correcting a deposit after the balance drops', () => {
    expect(exceedsPrincipal(0.30, 0.29999999999999716)).toBe(false)
    expect(exceedsPrincipal(0.31, 0.29999999999999716)).toBe(true)
    expect(availablePrincipal(0.1, 0.2)).toBe(0.3)
    expect(availablePrincipal(-2000, 10000, 0.1, 0.2)).toBe(8000.3)
    expect(exceedsPrincipal(7000, availablePrincipal(-2000, 10000))).toBe(false)
    expect(exceedsPrincipal(9000, availablePrincipal(-2000, 10000))).toBe(true)
  })
  it('requires bank interest for custom maturity dates, including month-end and leap-day corrections', () => {
    expect(needsBankInterest('2024-01-01', 3, '2025-01-01')).toBe(true)
    expect(needsBankInterest('2026-01-31', 3, '2026-04-30')).toBe(false)
    expect(needsBankInterest('2024-02-29', 12, '2025-02-28')).toBe(false)
    expect(needsBankInterest('2024-02-29', 12, '2025-03-01')).toBe(true)
  })
  it('keeps unconfirmed interest separate and sums valid fractional interest in cents', () => {
    const result = summarizeTerms([
      { status: 'active', currency: 'CNY', principal: 1, expected_interest: null, review_required: true },
      { status: 'active', currency: 'CNY', principal: 1, expected_interest: 0.1 },
      { status: 'active', currency: 'CNY', principal: 1, expected_interest: 0.2 },
    ])[0]
    expect(result).toMatchObject({ principal: 3, interest: 0.3, unconfirmed: 1, review: 1 })
  })
})
