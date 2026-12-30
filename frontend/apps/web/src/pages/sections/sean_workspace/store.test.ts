import { afterEach, expect, it, vi } from 'vitest'
import { clearReportReads, subscribeWorkspaceWrites } from '@beecount/api-client'
import { createWorkspaceStore } from './store'

afterEach(() => { vi.useRealTimers() })

it('shares pending requests and shows a warm preview while verifying a new visit', async () => {
  const store = createWorkspaceStore()
  const load = vi.fn(async () => ['food'])
  const list = store.entry('categories', load)
  const editor = store.entry('categories', load)
  expect(editor).toBe(list)
  const leave = list.subscribe(vi.fn())
  const close = editor.subscribe(vi.fn())
  await editor.refresh()
  expect(load).toHaveBeenCalledTimes(1)
  leave()
  close()
  const next = store.entry('categories', load)
  next.subscribe(vi.fn())
  expect(next.get()).toMatchObject({ data: ['food'], pending: true })
  await next.refresh()
  expect(load).toHaveBeenCalledTimes(2)
})

it('invalidates before a delayed sync read, coalesces signals, and discards late responses', async () => {
  vi.useFakeTimers()
  const store = createWorkspaceStore()
  let complete!: (v: number) => void
  const load = vi.fn(async () => 20).mockImplementationOnce(() => new Promise(resolve => { complete = resolve }))
  const entry = store.entry('ledger-1', load)
  entry.subscribe(vi.fn())
  const old = entry.refresh()
  await Promise.resolve()
  store.invalidate()
  store.invalidate()
  await vi.advanceTimersByTimeAsync(125)
  expect(entry.get().data).toBe(20)
  complete(10)
  await old
  expect(entry.get().data).toBe(20)
  expect(load).toHaveBeenCalledTimes(2)
  store.invalidate(true)
  expect(entry.get().data).toBeUndefined()
  store.stop()
})

it('does not reuse a prior ledger, filter, user or login and expires inactive previews', async () => {
  vi.useFakeTimers()
  const store = createWorkspaceStore()
  const load = async () => ['private']
  const item = store.entry('user:A:ledger:1:page:1', load)
  await item.refresh()
  for (const scope of ['user:B:ledger:1:page:1', 'user:A:ledger:2:page:1', 'user:A:ledger:1:page:2']) {
    expect(store.entry(scope, load).get().data).toBeUndefined()
  }
  expect(createWorkspaceStore().entry('user:A:ledger:1:page:1', load).get().data).toBeUndefined()
  await vi.advanceTimersByTimeAsync(61000)
  expect(store.entry('user:A:ledger:1:page:1', load).get().data).toBeUndefined()
})

it('invalidates inactive lists on write and deduplicates the explicit post-save refresh', async () => {
  vi.useFakeTimers()
  const store = createWorkspaceStore()
  const unsubscribe = subscribeWorkspaceWrites(() => store.invalidate())
  const load = vi.fn(async () => ['saved'])
  const active = store.entry('accounts', load)
  active.subscribe(vi.fn())
  await active.refresh()
  await store.entry('tags', load).refresh()
  clearReportReads('/write/ledgers/1/transactions')
  expect(store.entry('tags', load).get().data).toBeUndefined()
  await active.refresh()
  await vi.advanceTimersByTimeAsync(200)
  expect(load).toHaveBeenCalledTimes(3)
  unsubscribe()
})

it('keeps verified rows on network failure, allows retries and clears denied data', async () => {
  const store = createWorkspaceStore()
  const load = vi.fn(async () => ['old'])
  const item = store.entry('tags', load)
  await item.refresh()
  load.mockRejectedValueOnce(new Error('offline'))
  await item.refresh()
  expect(item.get()).toMatchObject({ failed: true, pending: false, data: ['old'] })
  load.mockResolvedValueOnce(['new'])
  await item.refresh()
  expect(item.get()).toMatchObject({ failed: false, data: ['new'] })
  load.mockRejectedValueOnce({ status: 403 })
  await item.refresh()
  expect(item.get().data).toBeUndefined()
})

it('skips transient searches and never reuses a different search result', async () => {
  vi.useFakeTimers()
  const store = createWorkspaceStore()
  const partial = vi.fn(async () => ['partial'])
  const leave = store.entry('tx:ca', partial, 160).subscribe(vi.fn())
  await vi.advanceTimersByTimeAsync(30)
  leave()
  const item = store.entry('tx:cafe', async () => ['cafe'], 160)
  item.subscribe(vi.fn())
  await vi.advanceTimersByTimeAsync(170)
  expect(partial).not.toHaveBeenCalled()
  expect(item.get().data).toEqual(['cafe'])
})
