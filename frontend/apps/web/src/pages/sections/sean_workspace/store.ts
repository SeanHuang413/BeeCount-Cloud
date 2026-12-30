export type Snapshot<T> = { data?: T; pending: boolean; failed: boolean; error?: unknown }
type Listener = () => void

// Reuse results only for immediate display. Every new reader revalidates.
export function createWorkspaceStore() {
  const entries = new Map<string, ReturnType<typeof createEntry<unknown>>>()
  let timer: ReturnType<typeof setTimeout> | undefined

  function createEntry<T>(load: () => Promise<T>, delay?: number) {
    let start: ReturnType<typeof setTimeout> | undefined
    const listeners = new Set<Listener>()
    let snapshot: Snapshot<T> = { pending: true, failed: false }
    let flight: Promise<void> | undefined
    let updated = Date.now()
    function publish(next: Snapshot<T>) {
      snapshot = next
      listeners.forEach(fn => fn())
    }
    function refresh(): Promise<void> {
      clearTimeout(start)
      if (flight) return flight
      const request = Promise.resolve().then(load).then(data => {
        if (request !== flight) return
        flight = undefined
        updated = Date.now()
        publish({ data, pending: false, failed: false })
      }, (error: unknown) => {
        if (request !== flight) return
        flight = undefined
        const status = (error as { status?: number } | null)?.status
        publish({ data: status === 401 || status === 403 ? undefined : snapshot.data, pending: false, failed: true, error })
      })
      flight = request
      publish({ data: snapshot.data, pending: true, failed: false })
      return request
    }
    return {
      get: () => snapshot,
      subscribe(fn: Listener) {
        listeners.add(fn)
        if (listeners.size === 1) {
          if (delay === undefined || snapshot.data !== undefined) void refresh()
          else start = setTimeout(refresh, delay)
        }
        return () => {
          listeners.delete(fn)
          if (!listeners.size) clearTimeout(start)
        }
      },
      refresh,
      active: () => listeners.size > 0,
      expired: () => !flight && (snapshot.failed || Date.now() - updated > 60_000),
      invalidate(drop: boolean) {
        clearTimeout(start)
        flight = undefined
        updated = 0
        publish({ data: drop ? undefined : snapshot.data, pending: true, failed: false })
      },
    }
  }

  function entry<T>(key: string, load: () => Promise<T>, delay?: number) {
    const old = entries.get(key)
    if (old && (old.active() || !old.expired())) return old as ReturnType<typeof createEntry<T>>
    for (const [id, item] of entries) {
      if (!item.active() && (item.expired() || entries.size >= 24)) entries.delete(id)
    }
    const item = createEntry(load, delay)
    entries.set(key, item)
    return item
  }

  // Obsolete responses lose ownership immediately. A burst of notifications
  // triggers one trailing read per visible resource, never a replay of old filters.
  function invalidate(drop = false) {
    for (const [key, item] of entries) {
      item.invalidate(drop || !item.active())
      if (!item.active()) entries.delete(key)
    }
    if (!timer) timer = setTimeout(() => {
      timer = undefined
      for (const item of entries.values()) {
        if (item.active() && item.get().pending) void item.refresh()
      }
    }, 120)
  }
  return { entry, invalidate, stop: () => { clearTimeout(timer); timer = undefined } }
}
