import type { SyncEventPayload } from '../../../context/SyncSocketContext'
import { clearReportReads, notifyReportSync } from '@beecount/api-client'

const changes = new Set(['sync_change','sync_change_batch','backup_restore','member_change','shared_resource_change'])

export function handleReportEvent(type?: string) {
  if (type && changes.has(type)) notifyReportSync()
}

// All reports re-read the current projection, so a single refresh covers every
// committed change in a burst, even when WS and pull carry the same version.
export function createReportRefresh() {
  let timer: ReturnType<typeof setTimeout> | undefined
  let dirty = false
  let version = 0
  let day = new Date().toDateString()
  function flush() {
    clearTimeout(timer)
    timer = undefined
    if (document.hidden || navigator.onLine === false || !dirty) return
    dirty = false
    notifyReportSync()
  }
  function invalidate() {
    clearReportReads()
    dirty = true
    if (!timer && !document.hidden && navigator.onLine !== false) timer = setTimeout(flush, 350)
  }
  function receive(event: SyncEventPayload) {
    if (!event.type || !changes.has(event.type)) return
    if (event.type === 'backup_restore') version = 0
    if (event.type === 'member_change' || event.type === 'backup_restore') {
      dirty = false
      clearTimeout(timer)
      timer = undefined
      notifyReportSync()
      return
    }
    let cursor = 0
    if ('serverCursor' in event && typeof event.serverCursor === 'number') cursor = event.serverCursor
    if (event.type === 'sync_change_batch' && 'changes' in event && Array.isArray(event.changes)) {
      for (const change of event.changes) cursor = Math.max(cursor, change.change_id)
    }
    if (cursor > 0 && Number.isSafeInteger(cursor)) {
      if (cursor <= version) return
      version = cursor
    }
    invalidate()
  }
  function resume() {
    const today = new Date().toDateString()
    if (today !== day) { day = today; invalidate() }
    if (dirty && !document.hidden && navigator.onLine !== false && !timer) timer = setTimeout(flush, 350)
  }
  function listen() {
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    window.addEventListener('pageshow', resume)
    return () => {
      clearTimeout(timer)
      timer = undefined
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
      window.removeEventListener('pageshow', resume)
    }
  }
  return { receive, listen }
}
