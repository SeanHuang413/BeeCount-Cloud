import { useLayoutEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { observeReportReads } from '@beecount/api-client'

export function SeanLoading() {
  const [visible, setVisible] = useState(false)
  useLayoutEffect(() => {
    let active = true
    let pending = 0
    let started: number | undefined
    let show: number | undefined
    let hide: number | undefined
    const unsubscribe = observeReportReads(() => {
      window.clearTimeout(hide)
      if (++pending === 1) {
        started ??= performance.now()
        show = window.setTimeout(() => setVisible(true), Math.max(0, 120 - (performance.now() - started)))
      }
      return () => {
        if (!active || --pending) return
        window.clearTimeout(show)
        // Keep one indicator across paginated reads and dependent requests.
        hide = window.setTimeout(() => {
          started = undefined
          setVisible(false)
        }, 180)
      }
    })
    return () => {
      active = false
      unsubscribe()
      window.clearTimeout(show)
      window.clearTimeout(hide)
    }
  }, [])
  if (!visible) return null
  return <div role="status" className="pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center">
    <div className="flex items-center gap-2 rounded-full border bg-background px-4 py-2 text-sm font-medium text-foreground shadow-md">
      <Loader2 aria-hidden="true" className="size-4 animate-spin text-primary motion-reduce:animate-none" />
      正在加载数据…
    </div>
  </div>
}
