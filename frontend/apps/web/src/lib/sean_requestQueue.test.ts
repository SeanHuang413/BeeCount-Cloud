import { describe, expect, it, vi } from 'vitest'
import { createRequestQueue } from './sean_requestQueue'

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

describe('background download queue', () => {
  it('limits a whole category-image burst while keeping every caller result', async () => {
    const queue = createRequestQueue(2)
    let active = 0, peak = 0
    const gates = Array.from({ length: 30 }, () => deferred<number>())
    const start = vi.fn()
    const requests = gates.map((gate, i) => queue.run(async () => {
      start(i); active++; peak = Math.max(peak, active)
      try { return await gate.promise } finally { active-- }
    }))
    await Promise.resolve()
    expect(start).toHaveBeenCalledTimes(2)
    gates.forEach((gate, i) => gate.resolve(i))
    expect(await Promise.all(requests)).toEqual(gates.map((_, i) => i))
    expect(peak).toBe(2)
  })
  it('does not hold an unrelated page-data request behind the image queue', async () => {
    const queue = createRequestQueue(2)
    const connections = createRequestQueue(6)
    const gate = deferred<number>()
    const images = Array.from({ length: 30 }, () => queue.run(() => connections.run(() => gate.promise)))
    // Fill the image scheduler first, before navigating to a new data page.
    await Promise.resolve()
    await Promise.resolve()
    const pageData = vi.fn().mockResolvedValue(['categories', 'accounts'])
    expect(await connections.run(pageData)).toEqual(['categories', 'accounts'])
    gate.resolve(1)
    await Promise.all(images)
  })
  it('starts pending jobs in order and releases capacity after rejection', async () => {
    const queue = createRequestQueue(1)
    const gate = deferred<number>()
    const order: number[] = []
    const first = queue.run(async () => { order.push(1); return gate.promise }).catch(() => 'failed')
    const second = queue.run(async () => { order.push(2); return 2 })
    const third = queue.run(async () => { order.push(3); return 3 })
    await Promise.resolve()
    expect(order).toEqual([1])
    gate.reject(new Error('network'))
    expect(await Promise.all([first, second, third])).toEqual(['failed', 2, 3])
    expect(order).toEqual([1, 2, 3])
  })
  it('handles a synchronously throwing download without stalling later jobs', async () => {
    const queue = createRequestQueue(1)
    const failed = queue.run(() => { throw new Error('bad image') }).catch(() => 'failed')
    const next = queue.run(async () => 'loaded')
    expect(await Promise.all([failed, next])).toEqual(['failed', 'loaded'])
  })
  it('rejects invalid concurrency values', () => {
    for (const limit of [0, -1, 1.5, NaN]) expect(() => createRequestQueue(limit)).toThrow()
  })
})
