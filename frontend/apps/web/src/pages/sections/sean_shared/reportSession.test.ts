import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { authedGet, authedPost, clearReportReads, installReportSession, subscribeReportSync } from '@beecount/api-client'
import { createReportCache, createReportSession, handleReportEvent } from './SeanReportCache'

const path = '/sean-investments'
const read = (url = path, token = 'session') => authedGet<number>(url, token)
let close: () => void
let requests = 0
beforeEach(()=>{
  requests = 0
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json(++requests)))
  close = installReportSession(createReportSession(createReportCache()))
})
afterEach(()=>{close(); vi.unstubAllGlobals()})

it('shares custom reads only while mounted and isolates filters, tokens and private endpoints',async()=>{
  expect(await Promise.all([read(),read()])).toEqual([1,1])
  expect(await read()).toBe(1)
  expect(await read(path,'other')).toBe(2)
  expect(await read('/read/workspace/accounts?offset=0')).toBe(3)
  expect(await read('/read/workspace/accounts?offset=1')).toBe(4)
  expect(await read('/auth/me')).toBe(5)
  expect(await read('/auth/me')).toBe(6)
  close()
  expect(await read()).toBe(7)
  expect(await read()).toBe(8)
})

it.each(['sync_change','sync_change_batch','backup_restore','member_change','shared_resource_change'])(
  'invalidates before refreshing active subscribers for %s',async type=>{
    expect(await read()).toBe(1)
    let result: Promise<number> | undefined
    const stop=subscribeReportSync(()=>{result=read()})
    try {
      handleReportEvent('backup_progress')
      expect(result).toBeUndefined()
      handleReportEvent(type)
      expect(await result).toBe(2)
    } finally {stop()}
  })

it('invalidates successful writes and manual refreshes, but not background pulls',async()=>{
  const url='/sean-finance/term-deposits'
  expect(await read(url)).toBe(1)
  await authedPost('/sync/pull','session',{})
  expect(await read(url)).toBe(1)
  await authedPost(url,'session',{})
  expect(await read(url)).toBe(4)
  clearReportReads()
  expect(await read(url)).toBe(5)
})

it('never lets a late response replace fresh data after a mobile change',async()=>{
  let finish!: (response: Response)=>void
  const old = new Promise<Response>(resolve=>{finish=resolve})
  vi.mocked(fetch).mockReturnValueOnce(old)
  const pending=read()
  await vi.waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1))
  handleReportEvent('sync_change')
  expect(await read()).toBe(1)
  finish(Response.json(0))
  await pending
  expect(await read()).toBe(1)
})
