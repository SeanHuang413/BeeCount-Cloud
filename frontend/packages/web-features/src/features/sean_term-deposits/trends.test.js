import { describe, expect, it } from 'vitest'
import { principalTrend, termEnd, termTrendMonths } from './trends'

const row = (fields = {}) => ({ id: 'a', currency: 'CNY', status: 'active', principal: 1000, start_date: '2026-01-01', maturity_date: '2026-03-01', ...fields })
const event = (action, before, after = before, fields = {}) => ({ id: 'event', action, created_at: '2026-05-05T04:00:00Z', payload: { before, after, ...fields } })
const at = (result, month) => result.points.find(point => point.month === month)

describe('term principal trend reconstruction', () => {
  it('separates new deposits from rollover principal and reinvested interest', () => {
    const old = row({ status: 'renewed', start_date: '2025-01-01' })
    const next = row({ id: 'b', parent_id: 'a', start_date: '2026-03-31', principal: 1350 })
    const history = { a: [event('renew', old, next, { top_up: '250', roll_interest: '100' })] }
    const result = principalTrend([old, next, row({ id: 'c', start_date: '2026-03-01', principal: 200 })], history, '2026-12-09', 'CNY')
    expect(at(result, '2026-03').investment).toBe(450)
    expect(at(result, '2026-03').value).toBe(1550)
    expect(at(result, '2026-03').investments.map(item => item.amount)).toEqual([250, 200])
    expect(at(result, '2026-04').investment).toBe(0)
  })
  it('counts an initial deposit even if withdrawn in that month, without counting withdrawn money negatively', () => {
    const deposit = row({ status: 'withdrawn', start_date: '2026-02-01', principal: 0.3 })
    const result = principalTrend([deposit], { a: [event('withdraw', deposit, deposit, { interest_date: '2026-02-15' })] }, '2026-12-09', 'CNY')
    expect(at(result, '2026-02')).toMatchObject({ investment: 0.3, value: 0 })
  })
  it('does not invent top-ups for legacy renewals but accepts a confirmed zero top-up', () => {
    const next = row({ id: 'b', parent_id: 'a', start_date: '2026-04-01' })
    const missing = principalTrend([next], {}, '2026-12-09', 'CNY')
    expect(missing.unknownInvestment).toBe(1)
    expect(at(missing, '2026-04').investment).toBeNull()
    const known = principalTrend([next], { a: [event('renew', row(), next, { top_up: '0', roll_interest: '50' })] }, '2026-12-09', 'CNY')
    expect(at(known, '2026-04').investment).toBe(0)
    expect(known.unknownInvestment).toBe(0)
  })
  it('keeps twelve calendar months across years and leap day, with the current month unfinished', () => {
    const months = termTrendMonths('2024-03-09')
    expect(months).toHaveLength(12)
    expect(months[0]).toEqual({ month: '2023-04', date: '2023-04-30', current: false })
    expect(months[10].date).toBe('2024-02-29')
    expect(months[11]).toEqual({ month: '2024-03', date: '2024-03-09', current: true })
  })
  it('counts principal from the start date and keeps overdue unprocessed deposits', () => {
    const result = principalTrend([row({ start_date: '2026-03-15' })], {}, '2026-12-09', 'CNY')
    expect(at(result, '2026-02').value).toBe(0)
    expect(at(result, '2026-03').value).toBe(1000)
    expect(at(result, '2026-12').value).toBe(1000)
  })
  it('uses the recorded settlement date rather than the date a backdated withdrawal was entered', () => {
    const deposit = row({ status: 'early_withdrawn' })
    const history = { a: [event('early_withdraw', deposit, deposit, { interest_date: '2026-02-15' })] }
    const result = principalTrend([deposit], history, '2026-12-09', 'CNY')
    expect(at(result, '2026-01').value).toBe(1000)
    expect(at(result, '2026-02').value).toBe(0)
    expect(result.fallback).toBe(0)
  })
  it('prefers the linked interest receipt date and does not count interest as principal', () => {
    const deposit = row({ status: 'withdrawn' })
    const result = principalTrend([deposit], { a: [event('withdraw', deposit, deposit, { actual_interest: '100', interest_date: '2026-04-01', interest_income: { date: '2026-03-31' } })] }, '2026-12-09', 'CNY')
    expect(at(result, '2026-02').value).toBe(1000)
    expect(at(result, '2026-03').value).toBe(0)
  })
  it('replaces the old principal on renewal day instead of double counting the two deposits', () => {
    const old = row({ status: 'renewed' })
    const next = row({ id: 'b', start_date: '2026-03-31', principal: 1250 })
    const result = principalTrend([old, next], { a: [event('renew', old, next)] }, '2026-12-09', 'CNY')
    expect(at(result, '2026-02').value).toBe(1000)
    expect(at(result, '2026-03').value).toBe(1250)
    expect(at(result, '2026-03').items.map(item => item.id)).toEqual(['b'])
  })
  it('excludes cancelled entries, future starts and other currencies while summing cents', () => {
    const result = principalTrend([row({ principal: 0.1 }), row({ id: 'b', principal: 0.2 }), row({ currency: 'USD' }), row({ status: 'cancelled' }), row({ start_date: '2027-01-01' })], {}, '2026-12-09', 'CNY')
    expect(at(result, '2026-12').value).toBe(0.3)
  })
  it('leaves affected months unknown when a closed deposit has no terminal event', () => {
    const result = principalTrend([row({ status: 'withdrawn', start_date: '2026-05-01' })], {}, '2026-12-09', 'CNY')
    expect(result.unknown).toBe(1)
    expect(at(result, '2026-04').value).toBe(0)
    expect(at(result, '2026-05').value).toBeNull()
    expect(at(result, '2026-12').value).toBeNull()
  })
  it('flags operation-date fallback for legacy records and ignores other deposits events', () => {
    const deposit = row({ status: 'withdrawn' })
    const events = [event('withdraw', row({ id: 'other' })), event('withdraw', deposit)]
    expect(termEnd(deposit, events)).toEqual({ date: '2026-05-05', fallback: true })
    const result = principalTrend([deposit], { a: events }, '2026-12-09', 'CNY')
    expect(result.fallback).toBe(1)
    expect(at(result, '2026-04').value).toBe(1000)
    expect(at(result, '2026-05').value).toBe(0)
  })
})
