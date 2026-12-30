import { createContext, useContext, useLayoutEffect, useState } from 'react'
import { observeReportReads } from '@beecount/api-client'
import { useT } from '@beecount/ui'
import { TopLoading } from '../sean_workspace/Progress'

export const ReportFallback = createContext<((loading: boolean) => void) | null>(null)

// Report routes share one indicator across lazy modules and subsequent data reads.
export function useReportFallback() {
  const setLoading = useContext(ReportFallback)
  useLayoutEffect(() => {
    setLoading?.(true)
    return () => setLoading?.(false)
  }, [setLoading])
  return setLoading !== null
}

export function SeanLoading({ opening }: { opening: boolean }) {
  const t = useT()
  const [reading, setReading] = useState(false)
  useLayoutEffect(() => {
    let active = true
    let pending = 0
    let started = 0
    let hide: number | undefined
    const unsubscribe = observeReportReads(() => {
      window.clearTimeout(hide)
      if (++pending === 1) {
        started = performance.now()
        setReading(true)
      }
      return () => {
        if (!active || --pending) return
        // The shared bar delays its own entrance. Fast cache hits must not
        // extend its lifetime past that delay. Bridge gaps between long reads.
        if (performance.now() - started < 120) setReading(false)
        else hide = window.setTimeout(() => setReading(false), 150)
      }
    })
    return () => {
      active = false
      unsubscribe()
      window.clearTimeout(hide)
    }
  }, [])
  return opening || reading ? <TopLoading label={t('common.loading')} /> : null
}
