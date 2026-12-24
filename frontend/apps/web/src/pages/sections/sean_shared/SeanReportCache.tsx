import { createContext, useLayoutEffect, useMemo } from 'react'
import { SeanLoading } from './SeanLoading'
import { Outlet, useLocation } from 'react-router-dom'
import { createRequestQueue } from '../../../lib/sean_requestQueue'
import { installReportSession, notifyReportSync } from '@beecount/api-client'
import { useSyncEvent } from '../../../context/SyncSocketContext'
import type { WorkspaceTransaction } from '@beecount/api-client'
import type { Progress } from './readReportData'

type Update = Progress | WorkspaceTransaction[]
type Listener = (update: Update) => void
type Entry = { now: Date; promise: Promise<unknown>; listeners: Set<Listener>; pending: boolean }
type Loader<T> = (current: () => boolean, publish: Listener) => Promise<T>

// Shared only within the authenticated Sean routes. Evict whole scans, never individual pages.
export function createReportCache(capacity = 8, ttl = 15000) {
  const entries = new Map<string,Entry>()
  const clear = () => entries.clear()
  function read<T>(parts: readonly unknown[], now: Date, load: Loader<T>, listen?: Listener) {
    const key = JSON.stringify(parts)
    for (const [id, entry] of entries) {
      const age = +now - +entry.now
      if (!entry.pending && (age < 0 || age >= ttl || now.toDateString() !== entry.now.toDateString())) {
        entries.delete(id)
      }
    }
    let entry = entries.get(key)
    if (!entry) {
      const listeners = new Set<Listener>()
      const current = () => entries.get(key) === entry
      const publish: Listener = update => {
        if (current()) listeners.forEach(fn => fn(update))
      }
      const promise = Promise.resolve().then(() => load(current,publish)).then(value => {
        if (current() && value == null) entries.delete(key)
        return value
      }).catch(error => {
        if (current()) entries.delete(key)
        throw error
      }).finally(() => {
        listeners.clear()
        if (entry) entry.pending = false
        for (const [id, item] of entries) {
          if (entries.size <= capacity) break
          if (!item.pending) entries.delete(id)
        }
      })
      entry = {now, promise, listeners, pending:true}
    }
    entries.delete(key)
    entries.set(key,entry)
    if (listen && entry.pending) entry.listeners.add(listen)
    return { now:entry.now, promise:entry.promise as Promise<T> }
  }
  return {clear, read}
}

export const ReportCache = createContext<ReturnType<typeof createReportCache> | null>(null)

export function createReportSession(scans: ReturnType<typeof createReportCache>) {
  const reads = createReportCache(48)
  // Only deduplicate in-flight transaction pages. Cache completed scans as a unit.
  const pages = createReportCache(8, 0)
  const queue = createRequestQueue(6)
  return {
    clear() { scans.clear(); reads.clear(); pages.clear() },
    read<T>(token: string, path: string, load: () => Promise<T>) {
      const store = /^\/(read\/workspace\/transactions|sean-investments\/trades)(?:\?|$)/.test(path) ? pages : reads
      return store.read([token,path],new Date(),()=>queue.run(load)).promise
    },
  }
}

const changes = new Set(['sync_change','sync_change_batch','backup_restore','member_change','shared_resource_change'])

export function handleReportEvent(type?: string) {
  if (type && changes.has(type)) notifyReportSync()
}

export function SeanReportRoutes() {
  const cache = useMemo(createReportCache, [])
  const location = useLocation()
  useLayoutEffect(()=>installReportSession(createReportSession(cache)),[cache])
  useSyncEvent('any', event=>handleReportEvent(event.type))
  return <ReportCache.Provider value={cache}><SeanLoading key={location.key} /><Outlet /></ReportCache.Provider>
}
