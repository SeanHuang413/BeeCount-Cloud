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

it('does not evict the ledger for investment edits, but invalidates trades and holdings', async () => {
  const accounts = '/read/workspace/accounts'
  const trades = '/sean-investments/trades?limit=15&offset=0'
  await read(accounts)
  await read(trades)
  await read(path)
  expect(await read(trades)).toBe(2)
  await authedPost('/sean-investments/prices','session',{})
  expect(await read(accounts)).toBe(1)
  expect(await read(trades)).toBe(5)
  expect(await read(path)).toBe(6)
})

it.each(['close','renew'])('invalidates ledger data on deposit %s, including interest posting', async action => {
  const accounts = '/read/workspace/accounts'
  const terms = '/sean-finance/term-deposits'
  await read(accounts)
  await read(terms + '/a/events')
  await authedPost(terms + '/a/' + action,'session',{})
  expect(await read(accounts)).toBe(4)
  expect(await read(terms + '/a/events')).toBe(5)
})

it('isolates event history from ordinary cache pressure and never retains bulk transaction pages', async () => {
  const terms = '/sean-finance/term-deposits'
  const page = '/read/workspace/transactions?limit=2000'
  await read(terms)
  for (let i=0; i<70; i++) await read(terms + '/' + i + '/events')
  expect(await read(terms)).toBe(1)
  expect(await read(terms + '/0/events')).toBe(2)
  expect(await read(page)).not.toBe(await read(page))
})
