import { expect, it } from 'vitest'
import { observeReportReads, trackReportRead } from '../../../packages/api-client/src/reportActivity'

it('tracks concurrent reads, failures and navigation without counting unrelated endpoints', async () => {
  let count = 0
  const stop = observeReportReads(() => {
    count++
    return () => { count-- }
  })
  const first = trackReportRead('/read/transactions', Promise.resolve(1))
  const second = trackReportRead('/sean-finance/budget-analysis', Promise.reject(new Error('offline')))
  const ignored = trackReportRead('/auth/me', Promise.resolve())
  expect(count).toBe(2)
  stop()
  const next = trackReportRead('/sean-investments', Promise.resolve())
  expect(count).toBe(2)
  await expect(second).rejects.toThrow('offline')
  expect(await first).toBe(1)
  await Promise.all([ignored,next])
  expect(count).toBe(0)
})
