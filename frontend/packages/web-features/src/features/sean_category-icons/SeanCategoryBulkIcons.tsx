import { useEffect, useRef, useState } from 'react'
import type { ReadCategory } from '@beecount/api-client'
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input } from '@beecount/ui'
import { CategoryIcon } from '../../components/CategoryIcon'
import { CATEGORY_ICON_PRESETS, filterCategoryIconPresets, type PresetGroup } from './catalog'
import { categoryPresetPalette } from './presetColors'
import { PresetGroupSelect, PresetImage } from './SeanCategoryPresetGrid'
import { planCategoryIconUpdates, type BulkIconPlan, type BulkIconResult, type BulkIconSelection } from './bulkIconUpdate'
import { useBulkIconMessages } from './bulkIconMessages'

export type BulkIconControls = { active: () => boolean; progress: (results: BulkIconResult[]) => void }
type Props = {
  userId: string
  enabled: boolean
  iconPreviewUrlByFileId: Record<string, string>
  load: () => Promise<ReadCategory[]>
  apply: (selections: BulkIconSelection[], controls: BulkIconControls) => Promise<BulkIconResult[]>
  onUpdated: () => Promise<void>
}

/** Standalone workflow. The host panel only needs a header action slot. */
export function SeanCategoryBulkIcons({ userId, enabled, iconPreviewUrlByFileId, load, apply, onUpdated }: Props) {
  const m = useBulkIconMessages()
  const [group, setGroup] = useState<PresetGroup>('all')
  const choices = filterCategoryIconPresets('', group)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [plans, setPlans] = useState<BulkIconPlan[]>([])
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [running, setRunning] = useState(false)
  const [results, setResults] = useState<BulkIconResult[] | null>(null)
  const [limited, setLimited] = useState(false)
  const alive = useRef(true)
  const busy = useRef(false)
  const stop = useRef(false)
  const epoch = useRef(0)
  useEffect(() => { alive.current = true; return () => { alive.current = false; stop.current = true; epoch.current++ } }, [])

  const reload = async () => {
    const request = ++epoch.current
    setLoading(true); setError(false); setResults(null); setPlans([]); setGroup('all'); setQuery(''); setPage(0)
    try {
      const rows = await load()
      if (!alive.current || request !== epoch.current) return
      setLimited(rows.length >= 5000)
      setPlans(planCategoryIconUpdates(rows, userId))
    } catch { if (alive.current && request === epoch.current) setError(true) }
    finally { if (alive.current && request === epoch.current) setLoading(false) }
  }
  const begin = async () => {
    if (busy.current) return
    const selections = plans.flatMap(plan => {
      const preset = CATEGORY_ICON_PRESETS.find(p => p.id === plan.presetId)
      return plan.selected && preset ? [{ category: plan.category, preset }] : []
    })
    if (!selections.length) return
    busy.current = true; stop.current = false; setRunning(true); setResults([])
    try {
      const completed = await apply(selections, {
        active: () => alive.current && !stop.current,
        progress: next => { if (alive.current) setResults(next) },
      })
      if (alive.current) setResults(completed)
    } catch { if (alive.current) setError(true) }
    finally {
      busy.current = false
      if (alive.current) { setRunning(false); void onUpdated().catch(() => setError(true)) }
    }
  }
  const selected = plans.filter(p => p.selected && p.presetId).length
  const filtered = plans.filter(p => p.category.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const pages = Math.max(1, Math.ceil(filtered.length / 25))
  const filteredIds = new Set(filtered.map(p => p.category.id))
  const locked = running || results !== null
  const resultById = new Map(results?.map(result => [result.id, result]))
  return <>
    <Button variant="outline" disabled={!enabled} title={!enabled ? m.disabled : undefined} onClick={() => { setOpen(true); void reload() }}>{m.title}</Button>
    <Dialog open={open} onOpenChange={next => { if (!busy.current) { setOpen(next); if (!next) epoch.current++ } }}>
      <DialogContent className="flex max-h-[88dvh] max-w-4xl flex-col overflow-hidden p-4 sm:p-6" showCloseButton={!running}>
        <DialogHeader className="pr-6"><DialogTitle>{m.title}</DialogTitle><DialogDescription>{m.hint}</DialogDescription></DialogHeader>
        <p className="text-xs text-muted-foreground">{m.defaults}</p>
        {limited ? <p role="status" className="text-sm text-muted-foreground">{m.limit}</p> : null}
        {error ? <p role="alert" className="text-sm text-destructive">{results !== null ? m.operationError : m.openError}</p> : null}
        <div className="flex flex-wrap items-center gap-2">
          <PresetGroupSelect value={group} onChange={setGroup} disabled={loading || locked} />
          <Input className="w-full min-w-0 sm:w-auto sm:min-w-48 sm:flex-1" aria-label={m.search} placeholder={m.search} value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} />
          <Button size="sm" variant="outline" disabled={loading || locked} onClick={() => setPlans(plans.map(p => filteredIds.has(p.category.id) ? { ...p, selected: !!p.presetId && (p.match === 'name' || p.match === 'keyword') && p.category.icon_type !== 'custom' && !p.category.icon_cloud_file_id && !p.category.custom_icon_path } : p))}>{m.safe}</Button>
          <Button size="sm" variant="outline" disabled={loading || locked} onClick={() => setPlans(plans.map(p => filteredIds.has(p.category.id) ? { ...p, selected: !!p.presetId } : p))}>{m.allMatched}</Button>
          <Button size="sm" variant="outline" disabled={loading || locked} onClick={() => setPlans(plans.map(p => ({ ...p, selected: false })))}>{m.clear}</Button>
        </div>
        {pages > 1 ? <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
          <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>{m.previous}</Button>
          <span>{m.page} {page + 1} / {pages}</span>
          <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{m.next}</Button>
        </div> : null}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-3" aria-busy={loading || running}>
          {loading ? <p className="py-6 text-center">{m.loading}</p> : !plans.length ? <p className="py-6 text-center">{m.empty}</p> : null}
          {filtered.slice(page * 25, (page + 1) * 25).map(plan => {
            const row = plan.category
            const preset = CATEGORY_ICON_PRESETS.find(p => p.id === plan.presetId)
            const result = resultById.get(row.id)
            return <article key={row.id} className="rounded-lg border p-3">
              <div className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" aria-label={m.selectFor + row.name} checked={plan.selected} disabled={locked || !preset} onChange={e => setPlans(plans.map(p => p.category.id === row.id ? { ...p, selected: e.target.checked } : p))} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap justify-between gap-2"><span className="break-words font-medium">{row.name}</span><span className={row.kind === 'income' ? 'text-income text-xs' : 'text-expense text-xs'}>{row.kind === 'income' ? '＋' : '－'}</span></div>
                  <p className="text-xs text-muted-foreground">{row.icon_type === 'custom' || row.icon_cloud_file_id || row.custom_icon_path ? m.custom : m[plan.match]}</p>
                  <div className="my-2 flex items-center gap-3">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">{m.current}<CategoryIcon icon={row.icon} iconType={row.icon_type} iconCloudFileId={row.icon_cloud_file_id} iconPreviewUrlByFileId={iconPreviewUrlByFileId} size={42} imageFit="contain" /></div>
                    <span aria-hidden>→</span><div className="flex items-center gap-2 text-xs text-muted-foreground">{m.proposed}{preset ? <PresetImage preset={preset} palette={categoryPresetPalette(row.kind)} /> : <span>—</span>}</div>
                  </div>
                  <select className="h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm" aria-label={m.presetFor + row.name} disabled={locked} value={plan.presetId} onChange={e => setPlans(plans.map(p => p.category.id === row.id ? { ...p, presetId: e.target.value, selected: !!e.target.value, match: e.target.value ? 'manual' : 'none' } : p))}>
                    <option value="">{m.choose}</option>
                    {preset && !choices.includes(preset) && <option value={preset.id}>{preset.label}</option>}
                    {choices.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                  {result ? <p className={result.status === 'failed' ? 'mt-2 text-xs text-destructive' : 'mt-2 text-xs text-muted-foreground'}>{m[result.status]}</p> : null}
                </div>
              </div>
            </article>
          })}
        </div>
        <div role="status" aria-live="polite" className="text-xs text-muted-foreground">
          {query.trim() || pages > 1 ? <p>{m.selectionHint}</p> : null}
          {m.selected} {selected} / {plans.length}{results ? ` · ${running ? results.length + ' / ' + selected : m.done} · ${m.updated} ${results.filter(r => r.status === 'updated').length} · ${m.failed} ${results.filter(r => r.status === 'failed').length}` : ''}
          <p className="mt-1">{running ? m.running : m.summary}</p>
        </div>
        <DialogFooter className="flex-wrap">
          {running ? <Button variant="outline" onClick={() => { stop.current = true }}>{m.stop}</Button> : <>
            <Button variant="outline" onClick={() => { epoch.current++; setOpen(false) }}>{m.cancel}</Button>
            {results !== null || error ? <Button disabled={loading} onClick={() => void reload()}>{m.reload}</Button> : <Button disabled={loading || !selected} onClick={() => void begin()}>{m.confirm} ({selected})</Button>}
          </>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>
}
