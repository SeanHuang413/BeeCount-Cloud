import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@beecount/api-client', () => ({ fetchWorkspaceTransactions: vi.fn(), fetchWorkspaceAccounts: vi.fn(), fetchWorkspaceCategories: vi.fn() }))
import { fetchWorkspaceTransactions, fetchWorkspaceCategories } from '@beecount/api-client'
import { readBudgetEarlier, readReportTransactions, readReportEntities, readReportCategories } from './readReportData'

describe('bounded Sean report reads', () => {
  beforeEach(() => vi.clearAllMocks())
  it('reports truncation and preserves the requested ledger/date range', async () => {
    fetchWorkspaceTransactions.mockImplementation(async (_, options) => ({ items: Array.from({ length: 2000 }, (_, i) => ({ id: `${options.offset + i}` })), total: 10001 }))
    const result = await readReportTransactions('token', 'shared-ledger', { dateFrom: '2026-01-01', dateTo: '2026-08-01' })
    expect(result).toMatchObject({ total: 10001, truncated: true })
    expect(result.transactions).toHaveLength(10000)
    expect(fetchWorkspaceTransactions).toHaveBeenCalledTimes(5)
    expect(fetchWorkspaceTransactions.mock.calls[0][1]).toMatchObject({ ledgerId: 'shared-ledger', dateFrom: '2026-01-01', dateTo: '2026-08-01' })
  })
  it('does not mark exactly 10000 transactions as truncated', async () => {
    fetchWorkspaceTransactions.mockResolvedValue({ items: Array(2000).fill({ id: 'a' }), total: 10000 })
    expect((await readReportTransactions('token', 'ledger', {})).truncated).toBe(false)
  })
  it('ignores a response whose request scope is obsolete', async () => {
    let active = true
    fetchWorkspaceTransactions.mockImplementation(async () => { active = false; return { items: [{ id: 'old' }], total: 1 } })
    expect(await readReportTransactions('token', 'old-ledger', {}, () => active)).toBeNull()
    expect(fetchWorkspaceTransactions).toHaveBeenCalledTimes(1)
  })
  it('paginates categories in the selected shared ledger', async () => {
    fetchWorkspaceCategories.mockImplementation(async (_, options) => options.offset === 0 ? Array(2000).fill({ id: 'a' }) : [{ id: 'last' }])
    const result = await readReportCategories('token', 'shared-ledger')
    expect(result.items).toHaveLength(2001)
    expect(result.truncated).toBe(false)
    expect(fetchWorkspaceCategories.mock.calls[1][1]).toMatchObject({ ledgerId: 'shared-ledger', offset: 2000 })
  })
  it('flags entities when the last permitted page is full', async () => {
    expect((await readReportEntities(async () => Array(2000).fill({}))).truncated).toBe(true)
  })
})

it('keeps offset order with three concurrent pages and a partial final page', async () => {
  const pending = new Map()
  const page = offset => ({ total: 8001, items: Array(Math.min(2000, 8001 - offset)).fill({ id: offset }) })
  fetchWorkspaceTransactions.mockImplementation((_, { offset }) => offset === 0 ? Promise.resolve(page(0))
    : new Promise(resolve => pending.set(offset, () => resolve(page(offset)))))
  const progress = vi.fn()
  const result = readReportTransactions('token', 'ledger', {}, () => true, progress)
  await Promise.resolve()
  expect([...pending.keys()]).toEqual([2000, 4000, 6000])
  pending.get(6000)()
  await Promise.resolve()
  pending.get(8000)()
  pending.get(4000)()
  pending.get(2000)()
  const { transactions } = await result
  expect(transactions.filter((_, i) => i % 2000 === 0).map(row => row.id)).toEqual([0, 2000, 4000, 6000, 8000])
  expect(progress).toHaveBeenLastCalledWith({ loaded: 8001, target: 8001 })
})

it('rejects a changed total instead of merging inconsistent pages', async () => {
  fetchWorkspaceTransactions.mockImplementation(async (_, { offset }) => ({
    total: offset ? 3999 : 4000, items: Array(2000).fill({}),
  }))
  await expect(readReportTransactions('token', 'ledger', {})).rejects.toThrow('changed')
})


it('shows the first expenses before concurrent batches finish and caps earlier months at the remaining capacity', async () => {
  const pending = []
  const preview = vi.fn()
  fetchWorkspaceTransactions.mockImplementation(async (_, {offset,limit,dateTo})=>{
    if (offset && !dateTo) await new Promise(resolve=>pending.push(resolve))
    const total = dateTo ? 6000 : 4501
    return {total,items:Array.from({length:Math.min(limit,total-offset)},(_,i)=>({id:offset+i}))}
  })
  const month = readReportTransactions('t','ledger',{txType:'expense'},()=>true,undefined,undefined,preview)
  await Promise.resolve()
  expect(preview.mock.calls[0][0].map(t=>t.id)).toEqual([0,1,2,3,4])
  expect(pending.length).toBe(2)
  pending.reverse().forEach(resolve=>resolve())
  const rows = (await month).transactions
  expect(rows).toHaveLength(4501)
  const previous = await readBudgetEarlier('t','ledger','2026-01-01','2026-12-01',rows.length,()=>true,vi.fn())
  expect(previous.transactions).toHaveLength(5499)
  expect(previous.truncated).toBe(true)
  expect(fetchWorkspaceTransactions.mock.calls.at(-1)[1]).toMatchObject({dateTo:'2026-12-01',offset:4000,limit:1499})
})

it('shares all four pages of a 6500-row scan between simultaneous reports', async () => {
  const {createReportCache} = await import('./SeanReportCache')
  const cache = createReportCache()
  fetchWorkspaceTransactions.mockClear()
  fetchWorkspaceTransactions.mockImplementation(async (_, {offset,limit})=>({
    total:6500,items:Array.from({length:Math.min(limit,6500-offset)},(_,i)=>({id:offset+i}))
  }))
  const scan = () => cache.read(['transactions','t','ledger'],new Date(),
    (active,publish)=>readReportTransactions('t','ledger',{},active,publish)).promise
  const [a,b] = await Promise.all([scan(),scan()])
  expect(a).toBe(b)
  expect(a.transactions).toHaveLength(6500)
  expect(a.transactions[6499].id).toBe(6499)
  expect(await scan()).toBe(a)
  expect(fetchWorkspaceTransactions.mock.calls.map(([,p])=>p.offset)).toEqual([0,2000,4000,6000])
})
