import { API_BASE } from '@beecount/api-client'

const POLL_INTERVAL_MS = 30_000

export interface SyncChangeEnvelope {
  change_id: number
  ledger_id: string
  entity_type: string
  entity_sync_id: string
  action: string
  payload: unknown
  updated_at: string
  updated_by_device_id?: string | null
}

export interface SyncPullResponse {
  changes: SyncChangeEnvelope[]
  server_cursor: number
  has_more: boolean
}

export function cursorKey(userId: string): string {
  return `beecount.sync.cursor.${userId}`
}

export function loadCursor(userId: string): number {
  if (typeof window === 'undefined') return 0
  let raw: string | null
  try { raw = window.localStorage.getItem(cursorKey(userId)) } catch { return 0 }
  const parsed = raw ? Number.parseInt(raw, 10) : 0
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

export function saveCursor(userId: string, cursor: number): void {
  if (typeof window === 'undefined') return
  if (!Number.isFinite(cursor) || cursor <= 0) return
  const current = loadCursor(userId)
  if (cursor <= current) return
  try { window.localStorage.setItem(cursorKey(userId), String(cursor)) } catch { /* Still deliver the batch. */ }
}

export function clearCursor(userId: string): void {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(cursorKey(userId))
}

/**
 * Fetch all changes since the caller's last-known cursor, draining the
 * ``has_more`` flag so callers don't have to loop manually. Returns the
 * final server cursor (already persisted) and total change count.
 */
export async function drainPull(
  token: string,
  userId: string,
  deviceId: string | null,
  active = () => true,
  start = loadCursor(userId),
  signal?: AbortSignal,
): Promise<{ changes: SyncChangeEnvelope[]; cursor: number }> {
  let cursor = start
  const collected: SyncChangeEnvelope[] = []
  // Cap the drain loop so a misbehaving server can't spin us forever.
  for (let iteration = 0; iteration < 50; iteration += 1) {
    const params = new URLSearchParams()
    params.set('since', String(cursor))
    params.set('limit', '1000')
    if (deviceId) params.set('device_id', deviceId)
    const url = `${API_BASE}/sync/pull?${params.toString()}`
    const res = await fetch(url, { signal, headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) {
      // Non-OK stops the drain; callers decide how to surface.
      break
    }
    const body = (await res.json()) as SyncPullResponse
    if (Array.isArray(body.changes) && body.changes.length > 0) {
      collected.push(...body.changes)
    }
    if (typeof body.server_cursor === 'number' && body.server_cursor > cursor) {
      cursor = body.server_cursor
    }
    if (!body.has_more || !active()) break
  }
  // Persist only pages that can be delivered together. A failed later page must not hide earlier changes.
  if (active()) saveCursor(userId, cursor)
  return { changes: collected, cursor }
}

export interface PollerControls {
  stop: () => void
  /** Force an immediate drain; honors in-flight ticks via a single-flight lock. */
  tickNow: () => Promise<void>
}

/**
 * Background polling fallback. Runs every POLL_INTERVAL_MS while the tab is
 * visible and a token is set. When WebSocket delivery is alive, this layer
 * just no-ops past the server's since-filter; when WS is down, it catches up.
 */
export function startPoller(params: {
  token: string
  userId: string
  deviceId: string | null
  onChanges: (changes: SyncChangeEnvelope[], cursor: number) => void
  checkPeer?: () => void
}): PollerControls {
  let stopped = false
  let running: Promise<void> | undefined
  let resumeTimer: ReturnType<typeof setTimeout> | undefined
  let resumedDuringPull = false
  let localCursor = 0
  let lastStart = -Infinity
  let controller: AbortController | undefined

  async function pull() {
    if (stopped) return
    const run = new AbortController()
    controller = run
    const timer = setTimeout(() => run.abort(), 20_000)
    try {
      const { changes, cursor } = await drainPull(params.token, params.userId, params.deviceId,
        () => !stopped && !run.signal.aborted, Math.max(localCursor, loadCursor(params.userId)), run.signal)
      if (stopped || run.signal.aborted) return
      localCursor = cursor
      if (changes.length) params.onChanges(changes, cursor)
    } finally {
      clearTimeout(timer)
      controller = undefined
    }
  }

  function offline() { controller?.abort() }

  function tick(): Promise<void> {
    if (stopped || document.hidden || navigator.onLine === false) return Promise.resolve()
    clearTimeout(resumeTimer)
    if (running) return running
    params.checkPeer?.()
    lastStart = Date.now()
    // On secure origins a peer already draining this user's stream will
    // publish the cursor via storage. Other origins still share in-tab work.
    const request = navigator.locks
      ? navigator.locks.request('beecount.pull.' + params.userId, { ifAvailable: true },
          async lock => { if (lock) await pull() }).then(() => undefined)
      : pull()
    running = request.catch(() => {
      // Keep the cursor unchanged on network failure. The next tick retries.
    }).finally(() => {
      running = undefined
      if (resumedDuringPull && !stopped) {
        resumedDuringPull = false
        resume()
      }
    })
    return running
  }

  // Mobile browsers often fire pageshow, online and visibilitychange together.
  function resume() {
    if (stopped || document.hidden || navigator.onLine === false) return
    if (running) {
      if (controller?.signal.aborted || Date.now() - lastStart >= 500) resumedDuringPull = true
      return
    }
    clearTimeout(resumeTimer)
    resumeTimer = setTimeout(() => { void tick() }, 120)
  }
  function pageShow(event: PageTransitionEvent) {
    if (event.persisted) resume()
  }
  document.addEventListener('visibilitychange', resume)
  window.addEventListener('online', resume)
  window.addEventListener('offline', offline)
  window.addEventListener('pageshow', pageShow)
  const interval = setInterval(tick, POLL_INTERVAL_MS)
  // A socket opening during startup joins this same pull.
  void Promise.resolve().then(tick)
  return {
    stop() {
      stopped = true
      clearInterval(interval)
      clearTimeout(resumeTimer)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
      window.removeEventListener('offline', offline)
      offline()
      window.removeEventListener('pageshow', pageShow)
    },
    tickNow: () => Date.now() - lastStart < 500 ? running ?? Promise.resolve() : tick(),
  }
}
