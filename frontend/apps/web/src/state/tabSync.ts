import { cursorKey, loadCursor } from './sync-client'

// One marker per user. It signals a committed change, never advances the pull
// cursor and contains no ledger, token, transaction data or account names.
export function watchTabSync(userId: string, changed: (cursor: number) => void) {
  const marker = 'beecount.sync.notice.' + userId
  const cursor = cursorKey(userId)
  let seen = loadCursor(userId)
  function readNotice() {
    try { return Number(localStorage.getItem(marker)) || 0 } catch { return 0 }
  }
  let lastNotice = readNotice()
  let delivered = 0
  function check() {
    const next = loadCursor(userId)
    const notice = readNotice()
    if (next === seen && notice === lastNotice) return
    const version = Math.max(next !== seen ? next : 0, notice !== lastNotice ? notice : 0)
    seen = next
    lastNotice = notice
    if (version > 0 && version === delivered) return
    delivered = version
    changed(version)
  }
  function storage(event: StorageEvent) {
    if (event.key === cursor || event.key === marker || event.key === null) check()
  }
  window.addEventListener('storage', storage)
  window.addEventListener('pageshow', check)
  document.addEventListener('visibilitychange', check)
  return {
    announce(version: unknown) {
      if (typeof version !== 'number' || !Number.isSafeInteger(version) || version <= 0) return
      delivered = version
      lastNotice = version
      try { localStorage.setItem(marker, String(version)) } catch { /* Pull remains available. */ }
    },
    check,
    pulled(version: number) { seen = version; delivered = version },
    stop() {
      window.removeEventListener('storage', storage)
      window.removeEventListener('pageshow', check)
      document.removeEventListener('visibilitychange', check)
    },
  }
}
