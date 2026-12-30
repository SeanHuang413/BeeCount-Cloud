import { createContext, useLayoutEffect, useMemo, useState } from 'react'
import { ReportFallback, SeanLoading } from './SeanLoading'
import { Outlet, useLocation } from 'react-router-dom'
import { createRequestQueue } from '../../../lib/sean_requestQueue'
import { createReportRefresh } from './reportRefresh'
export { handleReportEvent } from './reportRefresh'
import { installReportSession } from '@beecount/api-client'
import { useSyncEvent } from '../../../context/SyncSocketContext'
import type { WorkspaceTransaction } from '@beecount/api-client'
import type { Progress } from './readReportData'

type Update = Progress | WorkspaceTransaction[]
type Listener = (update: Update) => void
type Entry = { parts: readonly unknown[]; value?: unknown; ttl: number; now: Date; promise: Promise<unknown>; listeners: Set<Listener>; pending: boolean }
type Loader<T> = (current: () => boolean, publish: Listener) => Promise<T>

// Shared only within the authenticated Sean routes. Evict whole scans, never individual pages.
export function createReportCache(capacity = 8, ttl = 15000) {
  const entries = new Map<string,Entry>()
  function clear(matches?: (parts: readonly unknown[]) => boolean) {
    if (!matches) return entries.clear()
    for (const [id, entry] of entries) if (matches(entry.parts)) entries.delete(id)
  }
  function completed(now: Date, resource: string) {
    return [...entries.values()].filter(e => !e.pending && e.parts[0] === resource &&
      +now >= +e.now && +now - +e.now < e.ttl && now.toDateString() === e.now.toDateString())
  }
  function read<T>(parts: readonly unknown[], now: Date, load: Loader<T>, listen?: Listener, lifetime = ttl) {
    const key = JSON.stringify(parts)
    for (const [id, entry] of entries) {
      const age = +now - +entry.now
      if (now.toDateString() !== entry.now.toDateString() || (!entry.pending && (age < 0 || age >= entry.ttl))) {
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
        else if (current() && entry) entry.value = value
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
      entry = {parts, ttl: lifetime, now, promise, listeners, pending:true}
    }
    entries.delete(key)
    entries.set(key,entry)
    if (listen && entry.pending) entry.listeners.add(listen)
    return { now:entry.now, promise:entry.promise as Promise<T> }
  }
  return {clear, read, completed}
}

export const ReportCache = createContext<ReturnType<typeof createReportCache> | null>(null)

function lifetime(path: string) {
  const resource = path.split('?')[0]
  if (/^\/read\/exchange-rate/.test(resource)) return 600_000
  if (/\/(categories|tags|net-worth-history)$/.test(resource)) return 300_000
  if (/\/(budgets|term-deposits|benefits)$/.test(resource)) return 180_000
  if (/^\/(sean-investments|sean-finance\/card-plans|read\/workspace\/accounts)(\/|$)/.test(resource)) return 60_000
  return 15_000
}

export function createReportSession(scans: ReturnType<typeof createReportCache>) {
  const reads = createReportCache(64)
  // A large deposit history must not evict the account and category dictionaries.
  const events = createReportCache(256, 600_000)
  const trades = createReportCache(16, 60_000)
  // Only deduplicate in-flight transaction pages. Cache completed scans as a unit.
  const pages = createReportCache(8, 0)
  const queue = createRequestQueue(6)
  return {
    clear(path?: string) {
      if (path?.startsWith('/sean-finance/balance-sheets')) {
        reads.clear(parts => String(parts[1]).startsWith('/sean-finance/balance-sheets'))
        return
      }
      const investment = path?.startsWith('/sean-investments')
      // Closing or renewing a deposit can post interest to an official ledger.
      const term = path?.startsWith('/sean-finance/term-deposits') && !/\/(close|renew)(?:\?|$)/.test(path)
      if (investment || term) {
        // These Web-only writes have no effect on the ledger or official balances.
        const prefix = investment ? '/sean-investments' : '/sean-finance/term-'
        reads.clear(parts => String(parts[1]).startsWith(prefix))
        if (investment) {
          scans.clear(parts => parts[0] === 'investment-inflows')
          trades.clear()
          pages.clear(parts => String(parts[1]).startsWith('/sean-investments'))
        }
        else events.clear()
        return
      }
      if (path === '/sean-finance/card-plans') {
        scans.clear(parts => ['card-settings', 'card-repayments'].includes(String(parts[0])))
        reads.clear(parts => parts[1] === path)
        return
      }
      scans.clear(); reads.clear(); pages.clear(); events.clear(); trades.clear()
    },
    read<T>(token: string, path: string, load: () => Promise<T>) {
      const transaction = path.startsWith('/read/workspace/transactions')
      const event = /^\/sean-finance\/term-deposits\/[^/]+\/events$/.test(path)
      const trade = /^\/sean-investments\/trades(?:\?|$)/.test(path)
      // Scans with large pages must not splice cached offsets into a new snapshot.
      const smallPage = trade && Number(new URLSearchParams(path.split('?')[1]).get('limit') ?? 200) <= 100
      const store = event ? events : smallPage ? trades : transaction || trade ? pages : reads
      return store.read([token,path], new Date(), () => queue.run(load), undefined,
        store === reads ? lifetime(path) : undefined).promise
    },
  }
}

export function SeanReportRoutes() {
  const cache = useMemo(() => createReportCache(20), [])
  const location = useLocation()
  useLayoutEffect(()=>installReportSession(createReportSession(cache)),[cache])
  const refresh = useMemo(createReportRefresh, [])
  useLayoutEffect(refresh.listen, [refresh])
  useSyncEvent('any', refresh.receive)
  const [opening, setOpening] = useState(false)
  return <ReportCache.Provider value={cache}>
    <SeanLoading key={location.key} opening={opening} />
    <ReportFallback.Provider value={setOpening}><Outlet /></ReportFallback.Provider>
  </ReportCache.Provider>
}
