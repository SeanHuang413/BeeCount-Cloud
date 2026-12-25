import { expect, it, vi } from 'vitest'
import type { WorkspaceAccount } from '@beecount/api-client'
import { createReportCache } from './SeanReportCache'
import { readCardSnapshot } from './readCardSnapshot'

const mocks = vi.hoisted(() => ({ settings: vi.fn(), statements: vi.fn(), repayments: vi.fn() }))
vi.mock('@beecount/api-client', async original => ({
  ...await original<typeof import('@beecount/api-client')>(), readCardPlans: mocks.settings,
}))
vi.mock('@beecount/web-features', () => ({ readRepayments: mocks.repayments }))
vi.mock('./readReportData', () => ({ readReportTransactions: mocks.statements }))

it('shares parallel reads and shows balances and ordinary statements before plan history', async () => {
  const cache = createReportCache()
  const accounts = [{id:'c',account_type:'credit_card'}] as WorkspaceAccount[]
  let finish!: () => void
  let release!: () => void
  mocks.settings.mockResolvedValue([{ account:'c' }])
  mocks.statements.mockImplementation(() => new Promise(resolve => {
    release = () => resolve({transactions:[],total:0})
  }))
  mocks.repayments.mockImplementation(() => new Promise(resolve => {
    finish = () => resolve(new Map())
  }))
  const stages: string[] = []
  const read = () => readCardSnapshot('user',cache,accounts,()=>true,data=>stages.push(data.pending!))
  const first = read()
  const second = read()
  expect(stages).toEqual(['statements','statements'])
  await vi.waitFor(() => expect(mocks.repayments).toHaveBeenCalledOnce())
  release()
  await vi.waitFor(() => expect(stages.slice(2)).toEqual(['repayments','repayments']))
  finish()
  await Promise.all([first,second])
  await read()
  for (const fn of Object.values(mocks)) expect(fn).toHaveBeenCalledOnce()
  cache.clear()
  mocks.statements.mockResolvedValue({transactions:[],total:0})
  mocks.repayments.mockResolvedValue(new Map())
  await read()
  for (const fn of Object.values(mocks)) expect(fn).toHaveBeenCalledTimes(2)
})

it('keeps card reads for one minute without extending other reports or crossing midnight', async () => {
  const cache = createReportCache()
  const now = new Date(2026, 0, 1, 12)
  const load = vi.fn(async () => ({}))
  const read = (at: Date) => cache.read(['cards'], at, load, undefined, 60_000).promise
  const first = await read(now)
  expect(await read(new Date(+now + 59_999))).toBe(first)
  expect(await read(new Date(+now + 60_000))).not.toBe(first)
  expect(await read(new Date(2026,0,1,23,59,59))).not.toBe(await read(new Date(2026,0,2)))
})
