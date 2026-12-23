import { useRef, useState } from 'react'
import { exportSeanRecords, importSeanRecords, type RecordArchive, type RecordDomain, type RecordImportResult } from '@beecount/api-client'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@beecount/ui'

const names: Record<string, string> = {
  sean_term_deposit_labels: '定期标签', sean_term_deposits: '存单',
  sean_term_deposit_label_assignments: '标签关联', sean_term_deposit_events: '定期操作历史',
  sean_investment_accounts: '投资账户关联', sean_investment_positions: '投资品种',
  sean_investment_trades: '投资交易（含已删除记录）', sean_investment_operations: '投资操作历史',
  sean_investment_captures: '投资历史快照',
}

export function RecordTransfer({ token, domain, disabled, onImported }: {
  token: string; domain: RecordDomain; disabled?: boolean; onImported: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<{ archive: RecordArchive; result: RecordImportResult } | null>(null)
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('')
    try { await action() } catch (e) { setError(e instanceof Error ? e.message : '操作失败，请重试') }
    finally { setBusy(false) }
  }
  async function download() {
    const archive = await exportSeanRecords(token, domain)
    const blob = new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url; link.download = `beecount-${domain}-${new Date().toISOString().slice(0, 10)}.json`
    link.click(); URL.revokeObjectURL(url)
    setMessage('已导出全部记录，包含历史记录，不受当前页面筛选影响。')
  }
  async function read(file: File) {
    if (file.size > 20 * 1024 * 1024) throw new Error('文件不能超过 20 MB')
    const archive = JSON.parse(await file.text()) as RecordArchive
    if (archive?.format !== 'beecount-sean-records' || archive.version !== 1 || archive.domain !== domain) {
      throw new Error('请选择本模块导出的 JSON 迁移文件')
    }
    setPreview({ archive, result: await importSeanRecords(token, domain, archive) })
  }
  return <>
    <Button variant="outline" disabled={disabled || busy} onClick={() => void run(download)}>导出记录</Button>
    <Button variant="outline" disabled={disabled || busy} onClick={() => input.current?.click()}>导入记录</Button>
    <input ref={input} type="file" accept=".json,application/json" className="hidden" aria-label="导入迁移文件" onChange={e => {
      const file = e.target.files?.[0]; e.target.value = ''; if (file) void run(() => read(file))
    }} />
    {message ? <p role="status" className="w-full text-sm text-muted-foreground">{message}</p> : null}
    {error && !preview ? <p role="alert" className="w-full text-sm text-destructive">{error}</p> : null}
    <Dialog open={Boolean(preview)} onOpenChange={open => { if (!open && !busy) { setPreview(null); setError('') } }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>确认导入{domain === 'term' ? '定期' : '投资'}记录</DialogTitle>
        <DialogDescription>请先同步原账本及账户。按账户 ID 优先匹配，ID 不同则匹配唯一的同名同币种账户。导入只添加记录，不覆盖已有记录，不改账户余额，也不会重复生成利息收入或其他收支。</DialogDescription>
      </DialogHeader>
      <p className="text-sm">请先在旧服务器部署支持导出的版本，再导出迁移文件。文件包含财务资料，请妥善保管。</p>
      {preview ? <div className="space-y-2 text-sm"><p>文件导出时间：{new Date(preview.archive.exported_at).toLocaleString()}</p>
        {Object.entries(preview.result.tables).map(([table, count]) => <p key={table}>{names[table] || table}：新增 {count.inserted}，重复跳过 {count.skipped}</p>)}
        <p>合计新增 {preview.result.inserted}，跳过 {preview.result.skipped}。任何冲突或错误都会取消整次导入。</p>
      </div> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex gap-2"><Button variant="outline" disabled={busy} onClick={() => setPreview(null)}>取消</Button>
        <Button disabled={busy || !preview || preview.result.inserted === 0} onClick={() => void run(async () => {
          if (!preview) return
          const result = await importSeanRecords(token, domain, preview.archive, true)
          setPreview(null); setMessage(`导入成功：新增 ${result.inserted} 条，跳过 ${result.skipped} 条。`); onImported()
        })}>{busy ? '正在处理…' : '确认导入'}</Button></div>
      </DialogContent>
    </Dialog>
  </>
}
