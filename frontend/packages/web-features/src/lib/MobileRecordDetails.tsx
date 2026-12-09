import { useId, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@beecount/ui'

export function useMobileRecordExpansion(ids: string[]) {
  const prefix = useId()
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const allExpanded = ids.length > 0 && ids.every(id => expanded.has(id))
  return {
    isExpanded: (id: string) => expanded.has(id),
    panelId: (id: string) => `${prefix}-${id}`,
    allExpanded,
    toggle: (id: string) => setExpanded(previous => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    }),
    toggleAll: () => setExpanded(previous => {
      const next = new Set(previous)
      const collapse = ids.every(value => previous.has(value))
      for (const id of ids) {
        if (collapse) next.delete(id)
        else next.add(id)
      }
      return next
    }),
  }
}

export function MobileRecordToolbar({ count, allExpanded, onToggle }: { count: number; allExpanded: boolean; onToggle: () => void }) {
  return <div className="flex items-center justify-between gap-3 px-1 pb-2 text-xs text-muted-foreground"><span>当前列表 {count} 条</span><Button type="button" variant="ghost" className="h-8 px-2 text-xs" onClick={onToggle}>{allExpanded ? '收起全部' : '展开全部'}</Button></div>
}

export function MobileRecordToggle({ expanded, panelId, onToggle }: { expanded: boolean; panelId: string; onToggle: () => void }) {
  return <Button type="button" variant="ghost" className="mt-2 h-8 w-full justify-between border-t px-0 text-xs text-muted-foreground" aria-expanded={expanded} aria-controls={panelId} onClick={onToggle}>{expanded ? '收起资料' : '展开资料'}{expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}</Button>
}

export function MobileRecordFields({ fields }: { fields: { label: string; value: ReactNode; className?: string }[] }) {
  return <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">{fields.map(field => <div key={field.label} className="min-w-0"><dt className="text-[11px] leading-4 text-muted-foreground">{field.label}</dt><dd className={`mt-0.5 break-words text-sm font-medium leading-5 tabular-nums [overflow-wrap:anywhere] ${field.className || ''}`}>{field.value}</dd></div>)}</dl>
}
