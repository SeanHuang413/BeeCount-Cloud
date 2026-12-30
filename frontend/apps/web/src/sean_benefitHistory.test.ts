import { expect, it } from 'vitest'
import type { BenefitAccount } from '@beecount/api-client'
import { benefitHistory, benefitSeries } from '../../../packages/web-features/src/features/sean_benefits/history'

const account: BenefitAccount = {
  id: 'a', name: 'fund', currency: 'CNY', account_type: 'social_fund', official_opening: 10000,
  balance: 13500,
  official_entries: [
    { id: '3', day: '2026-02-01', cents: -500, label: '', note: '', kind: 'official' },
    { id: '2', day: '2026-02-01', cents: 1000, label: '', note: '', kind: 'official' },
    { id: '1', day: '2025-12-31', cents: 3000, label: '', note: '', kind: 'official' },
  ],
}

it('replays same-day entries before filtering and keeps annual and monthly totals distinct', () => {
  const h = benefitHistory(account, '2026-02')
  expect(h.entries.map(e => e.balance)).toEqual([13500, 14000, 13000])
  expect(h).toMatchObject({ up: 1000, down: 500, annual: 1000, increase: 4000, decrease: 500 })
  expect(benefitSeries([h], '2026-02', 4).map(p => p.balances[0])).toEqual([null, null, null, 135])
  expect(benefitSeries([h], '2026-02', -1).map(p => p.net)).toEqual([0, 5])
  expect(benefitSeries([h], '2026-02', 0)).toHaveLength(3)
})

it('does not invent past balances for new or unreconciled accounts', () => {
  const rows = [benefitHistory({ ...account, balance: 20000 }, '2026-02'),
    benefitHistory({ ...account, official_entries: [] }, '2026-02')]
  expect(benefitSeries(rows, '2026-02', 3).map(p => p.balances))
    .toEqual([[null, null], [null, null], [200, 135]])
})

it('uses the official opening once for insurance', () => {
  const h = benefitHistory({ ...account, account_type: 'insurance', official_opening: 13500,
    balance: 15000, official_entries: [
      { id: 'out', kind: 'official', cents: -500, label: '支出', day: '2026-03-03', note: '' },
      { id: 'in', kind: 'official', cents: 2000, label: '收入', day: '2026-03-01', note: '' },
    ] }, '2026-03')
  expect(h).toMatchObject({ opening: 13500, up: 2000, down: 500, annual: 2000, consistent: true })
  expect(h.entries.map(row => row.balance)).toEqual([15000, 15500])
  expect(benefitSeries([h], '2026-04', 3).map(p => p.balances[0])).toEqual([null, null, 150])
})

it('shows both individual effects but no net, incoming or outgoing group flow from internal transfers', () => {
  const leg = (cents: number) => benefitHistory({
    ...account, id: String(cents), official_opening: 10000,
    balance: 10000 + cents, official_entries: [{ id: 'transfer', kind: 'official', cents,
      label: '', note: '', day: '2026-03-01', internal: true, outgoing: cents < 0 }],
  }, '2026-03')
  const from = leg(-500), to = leg(500)
  expect(from.consistent && to.consistent).toBe(true)
  expect(benefitSeries([from], '2026-03', 1)[0].down).toBe(5)
  expect(benefitSeries([to], '2026-03', 1)[0].up).toBe(5)
  expect(benefitSeries([from, to], '2026-03', 1)[0]).toMatchObject({ up: 0, down: 0, net: 0, balances: [95, 105] })
})

it('ignores legacy fields even if the official feed is empty', () => {
  const mixed = { ...account, balance: 10000, official_entries: [],
    entries: [{ kind: 'manual', cents: 800, day: '2026-02-01' }] }
  const h = benefitHistory(mixed, '2026-02')
  expect(h).toMatchObject({ entries: [], annual: 0, up: 0, down: 0, increase: 0, decrease: 0 })
  expect(benefitSeries([h], '2026-02', 2).map(p => p.balances[0])).toEqual([null, 100])
})

it('uses monthly statements before official activity without inventing movements', () => {
  const row = benefitHistory({ ...account, official_entries: [] }, '2026-02')
  const saved = { ...account, rate: 1, principal: 0, balance: 72 }
  const series = benefitSeries([row], '2026-02', 0, [
    { month: '2025-10', accounts: [saved] },
    { month: '2025-11', accounts: [{ ...saved, balance: 0 }] },
    { month: '2025-12', accounts: [{ ...saved, currency: 'USD' }] },
    { month: '2026-02', accounts: [saved] },
  ])
  expect(series.map(p => p.balances[0])).toEqual([72, 0, null, null, 135])
  expect(series[0].net).toBeNull()
})
