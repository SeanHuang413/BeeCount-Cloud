import { expect, it } from 'vitest'
import type { BalanceSheet } from '@beecount/api-client'
import { compareSheets, sheetSeries } from '@beecount/web-features'

function sheet(month: string, net: number, currency = 'CNY'): BalanceSheet {
  return { month, currency, accounts: [], warnings: [], timezone: 'UTC', observed_at: '', archived_at: null,
    values: { net, assets: net + 50, debt: 50, ratio: null, term: null, liquid: null, other: null, investment: 0 } }
}
const history = { month: '2026-01', timezone: 'UTC', rows: [
  sheet('2026-01', 999), sheet('2025-12', 100), sheet('2025-11', 40, 'USD'), sheet('2025-09', 12),
] }

it('compares live January to saved December and excludes the saved current month', () => {
  expect(compareSheets(history, history.month, sheet(history.month, 125)).change).toBe(25)
  expect(compareSheets(history, history.month).closing).toBeUndefined()
  expect(sheetSeries(history, 'CNY').map(x => x.bucket)).toEqual(['2025-09', '2025-12'])
})
it('leaves gaps, incomplete data and cross-currency comparisons unavailable', () => {
  expect(compareSheets(history, '2025-12').change).toBeNull()
  expect(compareSheets(history, '2025-10').closing).toBeUndefined()
  expect(sheetSeries({ ...history, rows: [{ ...sheet('2025-12', 0), values: null }] }, 'CNY')).toEqual([])
})
