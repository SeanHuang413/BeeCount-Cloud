import { expect, it } from 'vitest'
import type { InvestmentTrade } from '@beecount/api-client'
import { roundTrips } from '../../../packages/web-features/src/features/sean_investment/roundTrips'

function trade(q: number, price: number, fee = 0): InvestmentTrade {
  return { action: q > 0 ? 'buy' : 'sell', quantity: Math.abs(q), unit_price: price, fee,
    id: String(q), position_id: 'p', revision: 1, deleted: false, happened_at: '2026-12-01T00:00:00Z', note: '', cash_amount: 0 }
}
const base = trade(1000, 10)

it('splits a sale across recent buys and a reverse leg without reusing shares', () => {
  const r = roundTrips([base, trade(500, 9), trade(300, 8), trade(-400, 8.5), trade(-600, 9.5),
    trade(200, 9), trade(500, 8), trade(-500, 9)])
  expect(r.pairs.map(p => p.cents)).toEqual([15000, -5000, 20000, 10000, 50000])
  expect(r.pairs[3].reverse).toBe(true)
  expect(r).toMatchObject({ total: 90000, held: 1000, reference: 10, saving: 0.9, percent: 9, pending: 0 })
})

it('conserves fees and rounded proceeds across fractional matches', () => {
  const r = roundTrips([base, trade(0.3, 1.05, 0.01), ...Array.from({ length: 3 }, () => trade(-0.1, 2, 0.01))])
  expect(r.pairs.reduce((n, p) => n + p.fees, 0)).toBe(4)
  expect(r.total).toBe(24)
  expect(r.pending).toBe(0)
})

it('leaves unmatched sales open and resets the cost comparison on re-entry', () => {
  const history = [base, trade(-300, 12), trade(100, 11)]
  expect(roundTrips(history)).toMatchObject({ pending: 200, saving: null, percent: null, total: 10000 })
  expect(roundTrips([...history, trade(-800, 11), trade(400, 8)])).toMatchObject({
    pending: 0, total: 10000, cycle: 0, reference: 8, saving: 0,
  })
})

it('does not pair deleted trades or cross splits', () => {
  const r = roundTrips([base, trade(100, 9), { ...trade(-100, 10), deleted: true },
    { ...trade(2200, 0), action: 'split' }, trade(-50, 5)])
  expect(r).toMatchObject({ held: 2150, total: 0, special: true, saving: null })
})

const regular = [trade(100, 10), trade(100, 9), trade(100, 8)]

it('protects regular buys and attributes only the later repurchase spread', () => {
  const sales = [...regular, trade(-100, 12)]
  expect(roundTrips(sales)).toMatchObject({ contributions: 3, pending: 100, total: 0, after: null })
  const r = roundTrips([...sales, trade(40, 11), trade(60, 11)])
  expect(r).toMatchObject({ total: 10000, cycle: 10000, reference: 9, pending: 0 })
  expect(r.pairs.map(p => p.reverse)).toEqual([true, true])
  expect(r.after).toBeCloseTo(2600 / 300)
  expect(r.percent).toBeCloseTo(100 / 27)
})

it('recognizes equal cash contributions and keeps a different trading lot available', () => {
  const r = roundTrips([base, trade(100, 10, 1), trade(125, 8, 2), trade(200, 5, 3),
    trade(50, 7), trade(-150, 8), trade(100, 9)])
  expect(r).toMatchObject({ contributions: 3, total: -5000, held: 1425 })
  expect(r.pairs.map(p => p.cents)).toEqual([5000, -10000])
  expect(r.after).toBeCloseTo(13056 / 1425)
  expect(r.reference).toBeCloseTo(13006 / 1425)
})

it('ignores liquidation before matching and separates closed cycles from new buys', () => {
  expect(roundTrips([...regular, trade(-300, 12)])).toMatchObject({ total: 0, pairs: [], after: null })
  const history = [base, trade(200, 8), trade(-100, 9), trade(-1100, 12, 5)]
  expect(roundTrips(history)).toMatchObject({ total: 10000, cycle: 0, pending: 0, after: null })
  expect(roundTrips([...history, trade(100, 11), trade(50, 9), trade(-50, 10)])).toMatchObject({
    total: 15000, cycle: 5000, reference: 11, after: 10.5, saving: 0.5,
  })
})

it('reconciles seeded alternating partial fills with independent net cash flows', () => {
  let seed = 98765
  const rand = (max: number) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % max
  for (let run = 0; run < 500; run++) {
    const rows = [base]
    let cash = 1000000
    const add = (q: number) => {
      const cents = 500 + rand(1000), fee = rand(100)
      rows.push(trade(q, cents / 100, fee / 100))
      cash += q * cents + fee
    }
    for (let i = 0; i < 12; i++) {
      const sign = i % 2 ? -1 : 1
      const q = 30 + rand(200), part = 1 + rand(q - 1)
      add(sign * q)
      add(-sign * part)
      add(-sign * (q - part))
    }
    const r = roundTrips(rows)
    expect(r.total).toBe(1000000 - cash)
    expect(r.after).toBeCloseTo(cash / 100000, 8)
    const used = new Map<InvestmentTrade, number>()
    for (const pair of r.pairs) for (const order of [pair.buy, pair.sell])
      used.set(order, (used.get(order) ?? 0) + pair.quantity)
    expect(rows.slice(1).every(t => used.get(t) === t.quantity)).toBe(true)
  }
})

it('splits a 1000-share reverse sale across two buybacks and allocates its fee once', () => {
  const partial = [trade(2000, 10), trade(-1000, 12, 5), trade(400, 11, 1)]
  expect(roundTrips(partial)).toMatchObject({ total: 39700, pending: 600, after: null })
  const r = roundTrips([...partial, trade(600, 10, 2)])
  expect(r.pairs.map(p => [p.reverse, p.quantity, p.fees, p.cents])).toEqual([
    [true, 400, 300, 39700], [true, 600, 500, 119500],
  ])
  expect(r).toMatchObject({ pending: 0, total: 159200, after: 9.204, saving: 0.796 })
  expect(roundTrips([base, ...partial.slice(1), trade(600, 10, 2)]).total).toBe(0)
})

const variable = [trade(500, 10), trade(600, 9), trade(400, 8), trade(500, 9)]

it('restores an irregular savings peak across months without selling the earlier contributions twice', () => {
  const sold = trade(-1000, 12)
  const first = { ...trade(400, 11), happened_at: '2027-01-10T00:00:00Z' }
  const second = { ...trade(600, 10), happened_at: '2027-02-01T00:00:00Z' }
  expect(roundTrips([...variable, sold, first])).toMatchObject({ pending: 600, reverse: true, total: 40000, after: null })
  const rows = [...variable, sold, first, second]
  const r = roundTrips(rows)
  expect(r).toMatchObject({ total: 160000, cycle: 160000, held: 2000, pending: 0, reference: 9.05, after: 8.25, saving: 0.8 })
  expect(r.pairs.map(p => [p.reverse, p.restored, p.quantity, p.completed])).toEqual([
    [true, true, 400, first.happened_at], [true, true, 600, second.happened_at],
  ])
  expect(roundTrips([...rows, trade(-2000, 15), trade(200, 10)])).toMatchObject({ total: 160000, cycle: 0, after: 10 })
})

it('prioritizes a recovered sale even when selling revisits a previous contribution level', () => {
  const r = roundTrips([...variable, trade(-500, 12), trade(-400, 11), trade(300, 13), trade(600, 14)])
  expect(r.pairs.every(p => p.reverse && p.restored)).toBe(true)
  expect(r.total).toBe(-190000)
  expect(r.saving).toBe(-0.95)
})

it('restores a forward position with multiple buys and sales, preserving the previous baseline', () => {
  const r = roundTrips([...variable, trade(310, 8), trade(290, 7), trade(-200, 9), trade(-400, 10)])
  expect(r.pairs.every(p => !p.reverse && p.restored)).toBe(true)
  expect(r.total).toBe(129000)
  expect(r.reference).toBe(9.05)
})

it('checks 250 uneven savings and split sale/buyback sequences against net proceeds', () => {
  for (let i = 1; i <= 250; i++) {
    const buys = [trade(501, 10), trade(602, 9), trade(403, 8), trade(504, 9)]
    const legs = [trade(-i, 12, 1), trade(i - 1000, 11, 2), trade(i + 80, 9, 3), trade(920 - i, 10, 4)]
    const r = roundTrips([...buys, ...legs])
    const cash = i * 12 + (1000 - i) * 11 - (i + 80) * 9 - (920 - i) * 10 - 10
    expect(r.total).toBe(cash * 100)
    expect(r.pairs.every(p => p.reverse && p.restored)).toBe(true)
    expect(r.pairs.reduce((sum, p) => sum + p.fees, 0)).toBe(1000)
    for (const t of legs) expect(r.pairs.reduce((n, p) => n + (p.buy === t || p.sell === t ? p.quantity : 0), 0)).toBe(t.quantity)
  }
})
