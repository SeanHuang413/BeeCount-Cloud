import { describe, expect, it } from 'vitest'
import { labelSections, share } from './summaryRows'
import { sortTermDeposits, summarizeLabels } from './labels'

const row = (id, days, start, extra = {}) => ({ id, status: 'active', days_remaining: days, start_date: start,
  maturity_date: new Date(Date.UTC(2026, 11, 3 + days)).toISOString().slice(0, 10), created_at: '2026-12-03T00:00:00Z',
  label_id: 'a', label_name: '备用金定期', currency: 'CNY', principal: 1, ...extra })

describe('term-deposit priorities and label classification', () => {
  it('puts due and upcoming deposits first, then latest starts, with closed history last', () => {
    const rows = [row('old', 80, '2025-01-01'), row('soon', 10, '2024-01-01'), row('due', -1, '2023-01-01'),
      row('new', 100, '2026-01-01'), row('today', 0, '2025-01-01'), row('tomorrow', 1, '2025-01-01'),
      row('closed', -3, '2026-11-01', { status: 'renewed' })]
    const original = rows.map(row => row.id)
    expect(sortTermDeposits(rows).map(row => row.id)).toEqual(['due', 'today', 'tomorrow', 'soon', 'new', 'old', 'closed'])
    expect(rows.map(row => row.id)).toEqual(original)
  })
  it('handles the 30/31 day boundary and resolves ties by creation time and stable ID', () => {
    const rows = [row('b', 31, '2026-12-01'), row('a', 30, '2020-01-01'),
      row('c', 31, '2026-12-01', { created_at: '2026-12-03T01:00:00Z' })]
    expect(sortTermDeposits(rows).map(row => row.id)).toEqual(['a', 'c', 'b'])
  })
  it('counts active principal only, separates overdue and upcoming, and keeps currencies apart', () => {
    const rows = [row('1', -1, '', { principal: 0.1 }), row('2', 0, '', { principal: 0.2 }),
      row('3', 1, ''), row('4', 30, ''), row('5', 31, ''), row('6', -20, '', { status: 'renewed', principal: 10000 }),
      row('7', 1, '', { currency: 'USD', principal: 10 }), row('8', 5, '', { label_id: null, label_name: null })]
    const groups = summarizeLabels(rows)
    expect(groups.find(row => row.labelId === 'a' && row.currency === 'CNY')).toMatchObject({ principal: 3.3, count: 5, due: 2, soon: 2 })
    expect(groups.find(row => row.currency === 'USD')).toMatchObject({ principal: 10, count: 1, due: 0, soon: 1 })
    expect(groups.find(row => row.labelId === 'unclassified')).toMatchObject({ name: '未分类', principal: 1, count: 1 })
  })
  it('groups by label identity so equally named labels do not accidentally merge', () => {
    expect(summarizeLabels([row('1', 1, ''), row('2', 1, '', { label_id: 'b' })])).toHaveLength(2)
  })
})

it('totals visible labels by currency and uses each subtotal as the share denominator', () => {
  const [cny, usd] = labelSections(summarizeLabels([
    row('1', 0, '', { principal: 1517 }),
    row('2', 30, '', { principal: 1515, label_id: null, label_name: null }),
    row('3', 31, '', { currency: 'USD', principal: 0.1 }),
    row('4', 1, '', { currency: 'USD', principal: 0.2, label_id: 'b' }),
    row('5', 0, '', { status: 'withdrawn' }),
  ]))
  expect(cny).toMatchObject({ currency: 'CNY', principal: 3032, count: 2, due: 1, soon: 1 })
  expect(cny.rows.map(r => share(r.principal, cny.principal))).toEqual(['50.03%', '49.97%'])
  expect(usd).toMatchObject({ currency: 'USD', principal: 0.3, count: 2, due: 0, soon: 1 })
  expect(labelSections([])).toEqual([])
})
