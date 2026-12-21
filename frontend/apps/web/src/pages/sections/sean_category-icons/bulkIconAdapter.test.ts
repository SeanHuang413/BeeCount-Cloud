import { beforeEach, expect, it, vi } from 'vitest'
import { ApiError, fetchWorkspaceCategories, updateCategory, uploadCategoryIcon, type ReadCategory } from '@beecount/api-client'
import { categoryPresetFile, categoryPresetPalette, type BulkIconSelection } from '@beecount/web-features'
import { applyCategoryIconUpdates } from './bulkIconAdapter'

vi.mock('@beecount/api-client', async importOriginal => ({ ...await importOriginal<typeof import('@beecount/api-client')>(), fetchWorkspaceCategories: vi.fn(), updateCategory: vi.fn(), uploadCategoryIcon: vi.fn() }))
vi.mock('@beecount/web-features', async importOriginal => ({ ...await importOriginal<typeof import('@beecount/web-features')>(), categoryPresetFile: vi.fn(), categoryPresetPalette: vi.fn() }))

const row: ReadCategory = { id: 'category', name: '美团', kind: 'expense', created_by_user_id: 'me', level: 2, sort_order: 7,
  parent_name: '精品购物', parent_sync_id: 'parent', icon: 'shopping_bag', icon_type: 'material', last_change_id: 1 }
const selection: BulkIconSelection = { category: row, preset: { id: 'merchant-meituan', label: '美团', keywords: [], src: '/meituan.svg', colorSrc: '/meituan.svg', sourceKind: 'svg' } }
const options = () => ({ token: 'token', ledgerId: 'ledger', userId: 'me', stillCurrent: () => true,
  retryOnConflict: async (_ledger: string, submit: (base: number) => Promise<'updated' | 'unchanged'>) => submit(99) })
const controls = () => ({ active: () => true, progress: vi.fn() })

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(fetchWorkspaceCategories).mockResolvedValue([row as never])
  vi.mocked(categoryPresetFile).mockResolvedValue(new Blob(['png']) as File)
  vi.mocked(uploadCategoryIcon).mockResolvedValue({ file_id: 'image', sha256: 'hash' } as never)
  vi.mocked(updateCategory).mockResolvedValue({} as never)
})

it('uses the actual kind for rendering and patches only the five icon fields', async () => {
  const result = await applyCategoryIconUpdates(options(), [selection], controls())
  expect(result[0].status).toBe('updated')
  expect(categoryPresetPalette).toHaveBeenCalledWith('expense')
  expect(updateCategory).toHaveBeenCalledTimes(1)
  expect(updateCategory).toHaveBeenCalledWith('token', 'ledger', 'category', 99, {
    icon: 'category', icon_type: 'custom', custom_icon_path: '', icon_cloud_file_id: 'image', icon_cloud_sha256: 'hash',
  })
})

it('skips categories edited between preview/upload and commit', async () => {
  vi.mocked(fetchWorkspaceCategories).mockResolvedValueOnce([row as never]).mockResolvedValue([{ ...row, parent_sync_id: 'new-parent' } as never])
  expect((await applyCategoryIconUpdates(options(), [selection], controls()))[0].status).toBe('changed')
  expect(updateCategory).not.toHaveBeenCalled()
})

it('refetches before each conflict retry instead of overwriting a new edit', async () => {
  vi.mocked(fetchWorkspaceCategories).mockResolvedValueOnce([row as never]).mockResolvedValueOnce([row as never]).mockResolvedValue([{ ...row, icon: 'new-icon' } as never])
  vi.mocked(updateCategory).mockRejectedValueOnce(new ApiError('conflict', { status: 409, code: 'WRITE_CONFLICT' }))
  const config = options()
  config.retryOnConflict = async (_ledger, submit) => { try { return await submit(1) } catch { return submit(2) } }
  expect((await applyCategoryIconUpdates(config, [selection], controls()))[0].status).toBe('changed')
  expect(updateCategory).toHaveBeenCalledTimes(1)
})

it('does not treat another category cursor bump as an edit to the selected row', async () => {
  vi.mocked(fetchWorkspaceCategories).mockResolvedValue([{ ...row, last_change_id: 500 } as never])
  expect((await applyCategoryIconUpdates(options(), [selection], controls()))[0].status).toBe('updated')
})

it('skips an identical saved PNG and leaves other fields untouched', async () => {
  const custom = { ...row, icon_type: 'custom', icon_cloud_sha256: 'hash' }
  vi.mocked(fetchWorkspaceCategories).mockResolvedValue([custom as never])
  expect((await applyCategoryIconUpdates(options(), [{ ...selection, category: custom }], controls()))[0].status).toBe('unchanged')
  expect(updateCategory).not.toHaveBeenCalled()
})

it('cancels stale account/ledger work and stops later rows after permission or rate-limit errors', async () => {
  expect((await applyCategoryIconUpdates({ ...options(), stillCurrent: () => false }, [selection], controls()))[0].status).toBe('stopped')
  expect(uploadCategoryIcon).not.toHaveBeenCalled()
  vi.mocked(uploadCategoryIcon).mockRejectedValueOnce(new ApiError('forbidden', { status: 403 }))
  const result = await applyCategoryIconUpdates(options(), [selection, selection], controls())
  expect(result.map(r => r.status)).toEqual(['failed', 'stopped'])
  expect(uploadCategoryIcon).toHaveBeenCalledTimes(1)
})
