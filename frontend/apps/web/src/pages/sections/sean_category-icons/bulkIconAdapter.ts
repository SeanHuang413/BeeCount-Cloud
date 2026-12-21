import { ApiError, fetchWorkspaceCategories, uploadCategoryIcon, updateCategory } from '@beecount/api-client'
import {
  BulkIconChangedError, BulkIconStoppedError, categoryIconFingerprint, categoryIconPatch, runBulkIconUpdate,
  type BulkIconControls, type BulkIconSelection,
  categoryPresetFile, categoryPresetPalette,
} from '@beecount/web-features'

type CommitStatus = 'updated' | 'unchanged'
type Options = {
  token: string
  ledgerId: string
  userId: string
  stillCurrent: () => boolean
  retryOnConflict: (ledgerId: string, submit: (base: number) => Promise<CommitStatus>) => Promise<CommitStatus>
}

/** Application adapter: no auth, refresh or HTTP logic is duplicated in the feature. */
export function applyCategoryIconUpdates(options: Options, selections: BulkIconSelection[], controls: BulkIconControls) {
  let authorized = true
  const active = () => authorized && options.stillCurrent() && controls.active()
  const assertActive = () => { if (!active()) throw new BulkIconStoppedError() }
  const validate = async (selection: BulkIconSelection) => {
    assertActive()
    const latest = (await fetchWorkspaceCategories(options.token, { q: selection.category.name, limit: 5000 })).find(row => row.id === selection.category.id)
    assertActive()
    if (!latest || latest.created_by_user_id !== options.userId || categoryIconFingerprint(latest) !== categoryIconFingerprint(selection.category)) throw new BulkIconChangedError()
    return latest
  }
  const guarded = async <T,>(action: () => Promise<T>) => {
    try { return await action() } catch (error) {
      if (error instanceof ApiError && [401, 403, 429].includes(error.status)) authorized = false
      throw error
    }
  }
  return runBulkIconUpdate(selections, {
    active,
    upload: selection => guarded(async () => {
      await validate(selection)
      const file = await categoryPresetFile(selection.preset, categoryPresetPalette(selection.category.kind))
      assertActive()
      const uploaded = await uploadCategoryIcon(options.token, file)
      assertActive()
      return { fileId: uploaded.file_id, sha256: uploaded.sha256 }
    }),
    commit: (selection, file) => guarded(() => options.retryOnConflict(options.ledgerId, async base => {
      // Revalidate inside every CAS retry, rather than overwriting a newer edit.
      const current = await validate(selection)
      if (current.icon_type === 'custom' && current.icon_cloud_sha256 === file.sha256) return 'unchanged'
      assertActive()
      await updateCategory(options.token, options.ledgerId, current.id, base, categoryIconPatch(file))
      return 'updated'
    })),
    progress: controls.progress,
  })
}
