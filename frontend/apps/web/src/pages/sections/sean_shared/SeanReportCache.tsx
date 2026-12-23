import { createContext, useMemo } from 'react'
import { Outlet } from 'react-router-dom'
import { useSyncRefresh } from '../../../context/SyncSocketContext'
import type { readReportTransactions, ReportRange } from './readReportData'

type Snapshot = { tx: NonNullable<Awaited<ReturnType<typeof readReportTransactions>>>; scope: ReportRange; now: Date }

// Only the last completed scan survives navigation within the Sean route group.
export function createReportCache() {
  let last: { key: string; value: Snapshot } | undefined
  let version = 0
  return {
    clear() { version++; last = undefined },
    begin(key: string, now: Date, reuse: boolean) {
      const id = ++version
      const age = last ? now.getTime() - last.value.now.getTime() : Infinity
      const hit = reuse && last?.key === key && age >= 0 && age < 15000
        && last.value.now.toDateString() === now.toDateString() ? last.value : undefined
      last = undefined
      return { hit, save(value: Snapshot) { if (id === version) last = { key, value } } }
    },
  }
}

export const ReportCache = createContext<ReturnType<typeof createReportCache> | null>(null)

export function SeanReportRoutes() {
  const cache = useMemo(createReportCache, [])
  useSyncRefresh(cache.clear)
  return <ReportCache.Provider value={cache}><Outlet /></ReportCache.Provider>
}
