import { expect, it } from 'vitest'
import { assetWindow } from '../../../packages/web-features/src/features/sean_asset-trends/assetTrend'

const row = (bucket: string, net_worth: number) => ({ bucket, net_worth, assets: net_worth + 200, liabilities: -200 })

it('ends at the selected month, preserves gaps and applies the current balance once', () => {
  const series = [row('2025-12', -100), row('2026-02', 20), row('2026-03', 500)]
  const result = assetWindow(series, row('2026-02', 50), '2026-02', 3, false)
  expect(result.data.map(item => item.net_worth)).toEqual([-100, null, 50])
  expect(result.growth).toBe(150)
  expect(result.rows).toHaveLength(2)
  expect(result.data[0].debt).toBe(200)
  expect(result.highest?.bucket).toBe('2026-02')
  expect(result.lowest?.bucket).toBe('2025-12')
})

it('limits annual windows to the selected year and skips missing or zero baselines', () => {
  const series = [row('2025-12', 45), row('2026-01', 0), row('2026-02', 50)]
  expect(assetWindow(series, undefined, '2026-02', 12, true).data).toHaveLength(2)
  expect(assetWindow(series, undefined, '2026-02', 12, true).growth).toBeNull()
  expect(assetWindow(series, undefined, '2026-02', 6, false).growth).toBeNull()
  expect(assetWindow(series, undefined, '2026-02', 12, false).data).toHaveLength(12)
})
