import { describe, expect, it } from 'vitest'
import { positionPerformance } from './positionPerformance'

const row = (fields = {}) => ({ quantity: 100, holding_cost: 1005, realized_gain: 0, dividends: 0, extra_fees: 0, total_gain: 195, ...fields })

describe('cumulative position performance', () => {
  it('matches the bank holding screenshot including sales and dividends', () => {
    expect(positionPerformance(row({ quantity: 3500, holding_cost: 11618.15, realized_gain: -21.33, dividends: 367.5, total_gain: -106.98 })))
      .toMatchObject({ gain: -106.98, dilutedCost: 11271.98, percent: -0.95 })
  })
  it('includes realized losses in both the gain and its cost basis', () => {
    const result = positionPerformance(row({ quantity: 4500, holding_cost: 3023, realized_gain: -185.34, total_gain: -629.84 }))
    expect(result).toMatchObject({ gain: -629.84, dilutedCost: 3208.34, percent: -19.63 })
    expect(result.dilutedPrice).toBeCloseTo(3208.34 / 4500, 8)
  })
  it('keeps ordinary holdings unchanged and counts independent fees once', () => {
    expect(positionPerformance(row())).toMatchObject({ gain: 195, dilutedCost: 1005, percent: 19.4 })
    expect(positionPerformance(row({ realized_gain: 73, dividends: 20, extra_fees: 10, total_gain: 278 })))
      .toMatchObject({ gain: 278, dilutedCost: 922, percent: 30.15 })
  })
  it('preserves zero and negative cost without showing misleading percentages', () => {
    expect(positionPerformance(row({ realized_gain: 1005 }))).toMatchObject({ dilutedCost: 0, dilutedPrice: 0, percent: null })
    expect(positionPerformance(row({ realized_gain: 1100 }))).toMatchObject({ dilutedCost: -95, dilutedPrice: -0.95, percent: null })
  })
  it('retains closed position gains without a unit cost or holding percentage', () => {
    expect(positionPerformance(row({ quantity: 0, holding_cost: 0, realized_gain: 73, total_gain: 73 })))
      .toMatchObject({ gain: 73, dilutedCost: -73, dilutedPrice: null, percent: null })
  })
  it('does not invent gains for missing prices and keeps fractional quantities', () => {
    expect(positionPerformance(row({ total_gain: null }))).toMatchObject({ gain: null, percent: null, dilutedCost: 1005 })
    const result = positionPerformance(row({ quantity: 0.12345678, holding_cost: 12.36, realized_gain: 0.01, dividends: 0.1, extra_fees: 0.02, total_gain: 0 }))
    expect(result.dilutedCost).toBe(12.27)
    expect(result.percent).toBe(0)
    expect(result.dilutedPrice).toBeCloseTo(12.27 / 0.12345678, 8)
  })
})
