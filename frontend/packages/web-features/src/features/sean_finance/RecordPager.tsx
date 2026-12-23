import { useState } from 'react'
import { Button } from '@beecount/ui'
import { lastOffset } from './recordPages'
export { defaultPageSize, lastOffset } from './recordPages'

export function RecordPager({ total, size, offset, disabled, onOffset, onSize }: {
  total: number; size: number; offset: number; disabled: boolean
  onOffset: (offset: number) => void; onSize: (size: number) => void
}) {
  const [draft, setDraft] = useState(String(size))
  const last = lastOffset(total, size)
  const apply = () => {
    const next = Number(draft)
    if (Number.isInteger(next) && next >= 1 && next <= 200 && next !== size && !disabled) {
      onOffset(0)
      onSize(next)
    } else setDraft(String(size))
  }
  return <nav aria-label="记录分页" className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
    <div className="flex flex-wrap items-center gap-2">
      <span>{total ? offset + 1 : 0}–{Math.min(offset + size, total)} / 共 {total} 条</span>
      <label className="flex items-center gap-1">每页
        <input type="number" aria-label="每页条数" title="每页 1 至 200 条，按回车或移开焦点生效"
          min={1} max={200} disabled={disabled} value={draft} onChange={e => setDraft(e.target.value)}
          onBlur={apply} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
          className="h-8 w-16 rounded-md border bg-background px-2 text-foreground" /> 条
      </label>
    </div>
    <div className="flex items-center gap-3">
      <Button size="sm" variant="outline" disabled={disabled || !offset} onClick={() => onOffset(offset - size)}>上一页</Button>
      <span className="tabular-nums">第 {1 + offset / size} / {1 + last / size} 页</span>
      <Button size="sm" variant="outline" disabled={disabled || offset >= last} onClick={() => onOffset(offset + size)}>下一页</Button>
    </div>
  </nav>
}
