import { useRef } from 'react'
import { fetchWorkspaceCategories } from '@beecount/api-client'
import { SeanCategoryBulkIcons } from '@beecount/web-features'
import { useAuth } from '../../../context/AuthContext'
import { useLedgers } from '../../../context/LedgersContext'
import { useAttachmentCache } from '../../../context/AttachmentCacheContext'
import { useLedgerWrite } from '../../../app/useLedgerWrite'
import { applyCategoryIconUpdates } from './bulkIconAdapter'

export function CategoryBulkIconAction({ onUpdated }: { onUpdated: () => Promise<void> }) {
  const { token, sessionUserId } = useAuth()
  const { activeLedgerId, currentLedger } = useLedgers()
  const { previewMap, ensureLoadedMany } = useAttachmentCache()
  const { retryOnConflict } = useLedgerWrite()
  const scope = `${sessionUserId || ''}:${activeLedgerId || ''}`
  const current = useRef(scope)
  current.current = scope
  return <SeanCategoryBulkIcons key={scope} userId={sessionUserId || ''}
    enabled={!!sessionUserId && !!activeLedgerId && currentLedger?.role === 'owner'} iconPreviewUrlByFileId={previewMap}
    load={async () => {
      const rows = await fetchWorkspaceCategories(token, { limit: 5000 })
      if (current.current !== scope) return []
      ensureLoadedMany(rows.map(row => row.icon_cloud_file_id || '').filter(Boolean))
      return rows
    }}
    apply={(selections, controls) => applyCategoryIconUpdates({
      token, ledgerId: activeLedgerId || '', userId: sessionUserId || '', retryOnConflict,
      stillCurrent: () => current.current === scope,
    }, selections, controls)}
    onUpdated={onUpdated} />
}
