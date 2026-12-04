import { useEffect, useState } from 'react'
import { fetchWorkspaceCategories, type ReadLedger, type SeanInterestPosting, type WorkspaceCategory } from '@beecount/api-client'
import { Input } from '@beecount/ui'

export function useInterestPosting(token: string, ledger: ReadLedger | null, currency: string, amount: string) {
  const [action, setAction] = useState<SeanInterestPosting['interest_action']>('create_income')
  const [category, setCategory] = useState(''), [categories, setCategories] = useState<WorkspaceCategory[]>([])
  const [date, setDate] = useState(new Date().toLocaleDateString('sv-SE')), [native, setNative] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    fetchWorkspaceCategories(token, { limit: 5000 }).then(rows => {
      if (!live) return
      const income = rows.filter(row => row.kind === 'income'); setCategories(income)
      const preferred = income.filter(row => /利息/.test(row.name))
      if (preferred.length === 1) setCategory(preferred[0].id)
    }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [token])
  const automatic = action === 'create_income' && Number(amount) > 0
  const foreign = Boolean(ledger && ledger.currency.toUpperCase() !== currency.toUpperCase())
  const payload: SeanInterestPosting = { interest_action: action, ledger_id: ledger?.ledger_id || null,
    interest_category_id: category || null, interest_date: date, interest_native_amount: foreign && native ? native : null }
  return { payload, automatic, valid: !automatic || Boolean(ledger?.role === 'owner' && date && (!foreign || Number(native) > 0)),
    fields: <div className="space-y-3 rounded-lg border p-3 text-sm">
      <label className="block space-y-1">利息入账方式<select aria-label="利息入账方式" className="h-10 w-full rounded-md border bg-background px-2" value={action} onChange={e => setAction(e.target.value as SeanInterestPosting['interest_action'])}><option value="create_income">自动生成一笔利息收入</option><option value="already_recorded">已在账本入账，不再生成</option></select></label>
      {action === 'create_income' ? <><p className="text-xs text-muted-foreground">收入记入当前账本「{ledger?.ledger_name || '未选择'}」和此存单的银行账户。请核对实际到账利息；确认前不入账，本金不记收入。</p>{ledger?.role !== 'owner' ? <p className="text-destructive">请先在顶部选择本人拥有的账本。</p> : null}<div className="grid gap-3 sm:grid-cols-2"><label>利息到账日期<Input aria-label="利息到账日期" type="date" max={new Date().toLocaleDateString('sv-SE')} value={date} onChange={e => setDate(e.target.value)} /></label><label>收入分类<select aria-label="利息收入分类" className="h-10 w-full rounded-md border bg-background px-2" value={category} onChange={e => setCategory(e.target.value)}><option value="">未分类</option>{categories.map(row => <option key={row.id} value={row.id}>{row.parent_name ? `${row.parent_name} / ` : ''}{row.name}</option>)}</select></label></div>{failed ? <p className="text-xs text-muted-foreground">分类读取失败，可选择未分类入账。</p> : null}{foreign ? <label className="block">折合账本金额（{ledger?.currency}）<Input aria-label="利息折合本位币金额" type="number" min="0.01" step="0.01" value={native} onChange={e => setNative(e.target.value)} /></label> : null}</> : <p className="text-xs text-muted-foreground">请确认实际利息已包含在原账户余额中，本次只处理存单。</p>}
    </div> }
}
