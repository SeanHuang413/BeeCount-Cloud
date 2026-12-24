import { useEffect, useRef } from 'react'
import { subscribeReportSync } from '@beecount/api-client'

// A change received while saving must not invalidate the form's mutation guard.
export function useSeanRefresh(refresh: () => void, saving = false) {
  const handler = useRef(refresh)
  handler.current = refresh
  const pending = useRef(false)
  useEffect(() => {
    if (!saving && pending.current) {
      pending.current = false
      handler.current()
    }
    return subscribeReportSync(() => {
      if (saving) pending.current = true
      else handler.current()
    })
  }, [saving])
}
