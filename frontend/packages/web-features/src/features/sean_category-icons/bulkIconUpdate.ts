import type { ReadCategory } from '@beecount/api-client'
import { CATEGORY_ICON_PRESETS, type CategoryIconPreset } from './catalog'

export type BulkIconPlan = {
  category: ReadCategory
  presetId: string
  selected: boolean
  match: 'name' | 'keyword' | 'ambiguous' | 'none' | 'manual'
}
export type BulkIconSelection = { category: ReadCategory; preset: CategoryIconPreset }
export type BulkIconResult = { id: string; name: string; status: 'updated' | 'unchanged' | 'changed' | 'failed' | 'stopped' }
export class BulkIconChangedError extends Error {}
export class BulkIconStoppedError extends Error {}

const normalize = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase()

/** Exact names take priority. Substrings and parent names never choose a child icon. */
export function planCategoryIconUpdates(categories: ReadCategory[], userId: string, presets = CATEGORY_ICON_PRESETS): BulkIconPlan[] {
  return categories.filter(row => row.created_by_user_id === userId && row.kind !== 'transfer').map(category => {
    const name = normalize(category.name)
    const exact = presets.filter(preset => normalize(preset.label) === name)
    const matches = exact.length ? exact : presets.filter(preset => preset.keywords.some(word => normalize(word) === name))
    const match = matches.length > 1 ? 'ambiguous' : matches.length === 0 ? 'none' : exact.length ? 'name' : 'keyword'
    const custom = category.icon_type === 'custom' || !!category.icon_cloud_file_id || !!category.custom_icon_path
    return { category, presetId: matches.length === 1 ? matches[0].id : '', selected: !custom && matches.length === 1, match }
  })
}

/** Exclude the user-global last_change_id: another category update changes it too. */
export function categoryIconFingerprint(row: ReadCategory): string {
  return JSON.stringify([row.id, row.created_by_user_id ?? '', row.name, row.kind, row.level,
    row.sort_order, row.parent_name ?? '', row.parent_sync_id ?? '', row.icon ?? '', row.icon_type ?? '',
    row.custom_icon_path ?? '', row.icon_cloud_file_id ?? '', row.icon_cloud_sha256 ?? ''])
}

export function categoryIconPatch(file: { fileId: string; sha256: string }) {
  return { icon: 'category', icon_type: 'custom', custom_icon_path: '', icon_cloud_file_id: file.fileId, icon_cloud_sha256: file.sha256 }
}

/** Each existing API commit is independent. Do not imply that the whole run rolls back. */
export async function runBulkIconUpdate(selections: BulkIconSelection[], dependencies: {
  active: () => boolean
  upload: (selection: BulkIconSelection) => Promise<{ fileId: string; sha256: string }>
  commit: (selection: BulkIconSelection, file: { fileId: string; sha256: string }) => Promise<'updated' | 'unchanged'>
  progress: (results: BulkIconResult[]) => void
}): Promise<BulkIconResult[]> {
  const results: BulkIconResult[] = []
  for (const selection of selections) {
    let status: BulkIconResult['status'] = 'stopped'
    if (dependencies.active()) {
      try {
        const file = await dependencies.upload(selection)
        if (dependencies.active()) status = await dependencies.commit(selection, file)
      } catch (error) {
        status = error instanceof BulkIconChangedError ? 'changed' : error instanceof BulkIconStoppedError ? 'stopped' : 'failed'
      }
    }
    results.push({ id: selection.category.id, name: selection.category.name, status })
    dependencies.progress([...results])
  }
  return results
}
