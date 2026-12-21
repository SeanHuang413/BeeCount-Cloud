import { expect, it, vi } from 'vitest'
import { termRequestId } from './termRequestId'

it('generates distinct UUIDs on HTTP without randomUUID', () => {
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
  try {
    const id = termRequestId()
    expect(id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
    expect(termRequestId()).not.toBe(id)
  } finally {
    vi.unstubAllGlobals()
  }
})
