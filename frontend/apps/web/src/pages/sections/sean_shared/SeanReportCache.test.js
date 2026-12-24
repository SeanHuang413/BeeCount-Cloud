import { expect, it, vi } from 'vitest'
import { createReportCache } from './SeanReportCache'
vi.mock('../../../context/SyncSocketContext', () => ({ useSyncEvent: vi.fn() }))

it('reuses matching fresh snapshots across pages and invalidates on manual refresh', async () => {
  const now = new Date(2026,1,1,12)
  const cache = createReportCache()
  const load = vi.fn(async()=>({rows:[]}))
  const read = (ledger,age)=>cache.read(['transactions','user',ledger],new Date(+now+age),load).promise
  const first = await read('ledger',0)
  expect(await read('other',500)).not.toBe(first)
  expect(await read('ledger',1000)).toBe(first)
  expect(await read('ledger',15000)).not.toBe(first)
  cache.clear()
  await read('ledger',15001)
  expect(load).toHaveBeenCalledTimes(4)
})

it('prevents stale requests repopulating the cache after sync', async () => {
  const now = new Date()
  const cache = createReportCache()
  let finish
  const pending = cache.read(['ledger'],now,()=>new Promise(resolve=>{finish=resolve}))
  await Promise.resolve()
  cache.clear()
  const fresh = cache.read(['ledger'],now,async()=>42)
  finish(null)
  await pending.promise
  expect(cache.read(['ledger'],now,async()=>0).promise).toBe(fresh.promise)
  expect(await fresh.promise).toBe(42)
})

it('shares one in-flight scan and progress but isolates resource, filter and session', async () => {
  const cache = createReportCache()
  const now = new Date()
  const a = vi.fn(), b = vi.fn()
  const load = vi.fn(async (current,publish)=>{
    expect(current()).toBe(true)
    publish({loaded:2000,target:6500})
    return Array(6500).fill({})
  })
  const key = ['transactions','session','ledger','2026-01','expense']
  const first = cache.read(key,now,load,a)
  const second = cache.read(key,now,load,b)
  expect(await first.promise).toBe(await second.promise)
  expect(load).toHaveBeenCalledTimes(1)
  expect(a.mock.calls).toEqual(b.mock.calls)
  expect(a).toHaveBeenCalledTimes(1)
  for (const index of [0,1,2,3,4]) {
    const changed = [...key]
    changed[index] += '-other'
    expect(cache.read(changed,now,async()=>[]).promise).not.toBe(first.promise)
  }
})

it('retries failures and does not keep completed reads past midnight', async () => {
  const cache = createReportCache()
  const now = new Date(2026,1,1,23,59,59)
  const read = cache.read(['accounts'],now,async()=>{throw Error('offline')})
  await expect(read.promise).rejects.toThrow('offline')
  expect(await cache.read(['accounts'],now,async()=>1).promise).toBe(1)
  expect(await cache.read(['accounts'],new Date(+now+2000),async()=>2).promise).toBe(2)
})
