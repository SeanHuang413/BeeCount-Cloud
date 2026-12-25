import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cursorKey, drainPull, loadCursor, startPoller } from './sync-client'
import { watchTabSync } from './tabSync'
import { createReportRefresh } from '../pages/sections/sean_shared/reportRefresh'
import { installReportSession, subscribeReportSync } from '@beecount/api-client'

const userId = 'user-a'
const options = { token: 'session', userId, deviceId: 'web' }
const response = (id: number, more = false) => Response.json({
  changes: id ? [{change_id:id, action:'delete', entity_type:'transaction'}] : [],
  server_cursor:id, has_more:more,
})
const cleanup: (() => void)[] = []
let doc: EventTarget & {hidden:boolean}
let browser: EventTarget & {localStorage:Storage}
beforeEach(() => {
  vi.useFakeTimers()
  const data = new Map<string,string>()
  const storage = { getItem:(key:string) => data.get(key) ?? null,
    setItem:(key:string, value:string) => data.set(key,value) } as unknown as Storage
  browser = Object.assign(new EventTarget(), { localStorage:storage })
  doc = Object.assign(new EventTarget(), {hidden:false})
  vi.stubGlobal('window',browser)
  vi.stubGlobal('localStorage',storage)
  vi.stubGlobal('document',doc)
  vi.stubGlobal('navigator',{onLine:true})
  vi.stubGlobal('fetch',vi.fn(async()=>response(0)))
})
afterEach(() => {
  cleanup.splice(0).forEach(stop=>stop())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('notifies a tab even when a peer has consumed the changes before its own pull', async () => {
  const changed = vi.fn()
  const peer = watchTabSync(userId,changed)
  cleanup.push(peer.stop)
  vi.mocked(fetch).mockResolvedValueOnce(response(42))
  await drainPull('token',userId,null)
  browser.dispatchEvent(Object.assign(new Event('storage'),{key:cursorKey(userId)}))
  expect(changed).toHaveBeenCalledWith(42)
  expect((await drainPull('token',userId,null)).changes).toHaveLength(0)
  peer.check()
  expect(changed).toHaveBeenCalledOnce()
})

it('recovers a missed storage event on foreground without advancing the pull cursor', () => {
  const changed = vi.fn()
  const a = watchTabSync(userId,vi.fn())
  const b = watchTabSync(userId,changed)
  const other = vi.fn()
  cleanup.push(a.stop,b.stop,watchTabSync('another',other).stop)
  a.announce(88)
  doc.dispatchEvent(new Event('visibilitychange'))
  browser.dispatchEvent(new Event('pageshow'))
  expect(changed).toHaveBeenCalledOnce()
  expect(changed).toHaveBeenCalledWith(88)
  expect(other).not.toHaveBeenCalled()
  expect(loadCursor(userId)).toBe(0)
})

it('coalesces startup, resume and network signals and stops on logout', async () => {
  const poll = startPoller({...options,onChanges:vi.fn()})
  cleanup.push(poll.stop)
  await Promise.all([poll.tickNow(),poll.tickNow()])
  expect(fetch).toHaveBeenCalledOnce()
  doc.hidden=true
  await vi.advanceTimersByTimeAsync(30_000)
  expect(fetch).toHaveBeenCalledOnce()
  doc.hidden=false
  doc.dispatchEvent(new Event('visibilitychange'))
  browser.dispatchEvent(new Event('online'))
  browser.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}))
  await vi.advanceTimersByTimeAsync(150)
  expect(fetch).toHaveBeenCalledTimes(2)
  poll.stop()
  browser.dispatchEvent(new Event('online'))
  await vi.advanceTimersByTimeAsync(31_000)
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('retries from the previous cursor when a later page fails', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(response(1,true)).mockRejectedValueOnce(new Error('offline'))
  await expect(drainPull('token',userId,null)).rejects.toThrow('offline')
  expect(loadCursor(userId)).toBe(0)
})

it('invalidates immediately and refreshes a burst once, including a later pull replay', async () => {
  const clear = vi.fn(), refresh = vi.fn()
  cleanup.push(installReportSession({clear,read: (_token,_path,load)=>load()}),subscribeReportSync(refresh))
  const sync = createReportRefresh()
  cleanup.push(sync.listen())
  for (let id=1;id<=10;id++) sync.receive({type:'sync_change',serverCursor:id})
  expect(clear).toHaveBeenCalled()
  expect(refresh).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(350)
  sync.receive({type:'sync_change_batch',changes:[{change_id:10}]})
  await vi.advanceTimersByTimeAsync(500)
  expect(refresh).toHaveBeenCalledOnce()
  sync.receive({type:'sync_change',serverCursor:11})
  await vi.advanceTimersByTimeAsync(350)
  expect(refresh).toHaveBeenCalledTimes(2)
})

it('defers hidden reads until visible and follows changes that arrive during refresh', async () => {
  const sync = createReportRefresh()
  const refresh = vi.fn(() => {
    if (refresh.mock.calls.length === 1) sync.receive({type:'sync_change',serverCursor:2})
  })
  cleanup.push(sync.listen(),subscribeReportSync(refresh))
  doc.hidden=true
  sync.receive({type:'sync_change',serverCursor:1})
  await vi.advanceTimersByTimeAsync(500)
  expect(refresh).not.toHaveBeenCalled()
  doc.hidden=false
  doc.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(750)
  expect(refresh).toHaveBeenCalledTimes(2)
})
