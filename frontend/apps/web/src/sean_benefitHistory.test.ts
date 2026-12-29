import { expect, it } from 'vitest'
import type { BenefitAccount } from '@beecount/api-client'
import { benefitHistory, benefitSeries } from '../../../packages/web-features/src/features/sean_benefits/history'

const account: BenefitAccount = {
  id: 'a', name: 'fund', currency: 'CNY', account_type: 'social_fund', opening: 10000,
  expected: 13500, balance: 13500, blocked: '', revision: '1',
  entries: [
    { id: '3', day: '2026-02-01', cents: -500, label: '', note: '', kind: 'manual' },
    { id: '2', day: '2026-02-01', cents: 1000, label: '', note: '', kind: 'external' },
    { id: '1', day: '2025-12-31', cents: 3000, label: '', note: '', kind: 'manual' },
  ],
}

it('replays same-day entries before filtering and keeps annual and monthly totals distinct', () => {
  const h = benefitHistory(account, '2026-02')
  expect(h.entries.map(e => e.balance)).toEqual([13500, 14000, 13000])
  expect(h).toMatchObject({ up: 1000, down: 500, annual: 1000, increase: 4000, decrease: 500 })
  expect(benefitSeries([h], '2026-02', 4).map(p => p.balances[0])).toEqual([null, 130, 130, 135])
  expect(benefitSeries([h], '2026-02', -1).map(p => p.net)).toEqual([0, 5])
  expect(benefitSeries([h], '2026-02', 0)).toHaveLength(3)
})

it('does not invent past balances for new or unreconciled accounts', () => {
  const rows = [benefitHistory({ ...account, balance: 20000 }, '2026-02'),
    benefitHistory({ ...account, entries: [] }, '2026-02')]
  expect(benefitSeries(rows, '2026-02', 3).map(p => p.balances))
    .toEqual([[null, null], [null, null], [200, 135]])
})
