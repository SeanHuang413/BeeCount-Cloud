import { useRef, useState } from 'react'
import { TermLabelBadge } from './TermLabelBadge'
import { createSeanTermLabel, renameSeanTermLabel, type SeanTermLabel } from '@beecount/api-client'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input } from '@beecount/ui'

export function TermLabelManager({ token, labels, open, onOpenChange, onChanged }: {
  token: string; labels: SeanTermLabel[]; open: boolean; onOpenChange: (open: boolean) => void; onChanged: () => Promise<void>
}) {
  const [name, setName] = useState(''), [editId, setEditId] = useState<string | null>(null)
  const [editRevision, setEditRevision] = useState(0)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const guard = useRef(false)
  const save = async () => {
    if (guard.current || !name.trim()) return
    guard.current = true; setBusy(true); setError('')
    try {
      if (editId) { const current = labels.find(row => row.id === editId); if (!current) throw new Error('标签已变更，请关闭并刷新。'); await renameSeanTermLabel(token, editId, name.trim(), editRevision) }
      else await createSeanTermLabel(token, name.trim())
      setName(''); setEditId(null); await onChanged()
    } catch (e) { setError(e instanceof Error ? e.message : '标签保存失败，请重试。') }
    finally { guard.current = false; setBusy(false) }
  }
  return <Dialog open={open} onOpenChange={value => { if (!busy) onOpenChange(value) }}><DialogContent className="max-h-[80vh] max-w-lg overflow-y-auto"><DialogHeader><DialogTitle>管理定期标签</DialogTitle><DialogDescription>每张存单选择一个标签，作为定期分类；改名会更新当前展示，原操作历史保留。</DialogDescription></DialogHeader>
    <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void save() }}><Input className="min-w-0 flex-1" aria-label="定期标签名称" placeholder="例如：备用金定期" maxLength={80} required value={name} onChange={e => setName(e.target.value)} /><Button type="submit" disabled={busy || !name.trim()}>{busy ? '正在保存…' : editId ? '保存改名' : '新增标签'}</Button>{editId ? <Button type="button" variant="ghost" disabled={busy} onClick={() => { setEditId(null); setName('') }}>取消改名</Button> : null}</form>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="space-y-2">{labels.map(label => <div key={label.id} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm"><TermLabelBadge name={label.name} /><Button size="sm" variant="outline" disabled={busy} onClick={() => { setEditId(label.id); setEditRevision(label.revision); setName(label.name); setError('') }}>改名</Button></div>)}{!labels.length ? <p className="text-sm text-muted-foreground">暂无标签。已有存单默认归入“未分类”。</p> : null}</div>
  </DialogContent></Dialog>
}
