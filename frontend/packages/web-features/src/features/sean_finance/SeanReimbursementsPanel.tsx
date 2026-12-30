import { RecordIcon } from '../sean_shared/RecordIcon'
import { useSeanRefresh } from '../../lib/useSeanRefresh'
import { DashboardHelp } from '../sean_dashboard/Help'
import { useEffect, useMemo, useRef, useState } from 'react'
import { addSeanReceipt, createSeanClaim, deleteSeanClaim, deleteSeanReceipt, fetchSeanClaims, type SeanReimbursementClaim, type WorkspaceTransaction } from '@beecount/api-client'
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from '@beecount/ui'
import { financeMoney as money } from './format'

type Props = { scopeText?: string; token: string; ledgerId: string; currency: string; transactions: WorkspaceTransaction[]; loading: boolean }
const txLabel = (tx: WorkspaceTransaction, base: string) => `${new Date(tx.happened_at).toLocaleDateString()} · ${tx.note || tx.category_name || '未命名交易'} · ${money(tx.amount, tx.currency_code || base)}`

function ReceiptForm({ row, transactions, currency, busy, onAdd }: { row: SeanReimbursementClaim; transactions: WorkspaceTransaction[]; currency: string; busy: boolean; onAdd: (income: string, amount: string) => void }) {
  const [income, setIncome] = useState('')
  const [amount, setAmount] = useState('')
  const [search, setSearch] = useState('')
  const options = transactions.filter(tx => tx.tx_type === 'income' && (tx.currency_code || currency).toUpperCase() === row.currency && !row.receipts.some(r => r.income_id === tx.id) && txLabel(tx, currency).toLowerCase().includes(search.toLowerCase()))
  return <div className="mt-3 space-y-2 rounded-lg bg-muted/30 p-3"><p className="text-xs text-muted-foreground">明确选择一笔实际到账收入。允许分次报销，收入可拆分到多笔支出。</p><Input aria-label={`搜索到账收入 ${row.id}`} placeholder="搜索收入备注或日期" value={search} onChange={e => { setSearch(e.target.value); setIncome('') }} /><select aria-label={`选择到账收入 ${row.id}`} className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={income} onChange={e => setIncome(e.target.value)}><option value="">选择到账收入</option>{options.map(tx => <option key={tx.id} value={tx.id}>{txLabel(tx, currency)}</option>)}</select><div className="flex flex-wrap gap-2"><Input className="min-w-0 flex-1" aria-label={`本次关联金额 ${row.id}`} placeholder={`本次关联金额（${row.currency}）`} type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} /><Button disabled={busy || !income || !(Number(amount) > 0) || Number(amount) > row.remaining} onClick={() => { onAdd(income, amount) }}>确认关联</Button></div></div>
}

export function SeanReimbursementsPanel({ scopeText, token, ledgerId, currency, transactions, loading }: Props) {
  const [rows, setRows] = useState<SeanReimbursementClaim[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [expense, setExpense] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('pending')
  const [expanded, setExpanded] = useState<string | null>(null)
  const generation = useRef(0)
  const mutateGuard = useRef(false)
  const [revision, setRevision] = useState(0)
  useSeanRefresh(()=>setRevision(v=>v+1), busy)
  useEffect(() => { const request = ++generation.current; setRows([]); setError(''); fetchSeanClaims(token, ledgerId).then(x => { if (request === generation.current) setRows(x) }).catch(() => { if (request === generation.current) setError('待收清单加载失败，请刷新重试。') }); return () => { generation.current++ } }, [token, ledgerId, revision])
  const mutate = async (work: () => Promise<unknown>) => {
    if (mutateGuard.current) return
    mutateGuard.current = true; setBusy(true); setError(''); const request = generation.current
    try { await work(); const fresh = await fetchSeanClaims(token, ledgerId); if (request === generation.current) { setRows(fresh); setExpense(''); setAmount(''); setNote('') } }
    catch (e) { if (request === generation.current) setError(`保存未完成：${e instanceof Error ? e.message : '请刷新后核对关联金额及交易状态'}`) }
    finally { mutateGuard.current = false; if (request === generation.current) setBusy(false) }
  }
  const totals = useMemo(() => { const map = new Map<string, number>(); for (const row of rows) if (!row.review_required) map.set(row.currency, (map.get(row.currency) || 0) + row.remaining); return [...map] }, [rows])
  const expenses = transactions.filter(tx => tx.tx_type === 'expense' && !rows.some(row => row.expense_id === tx.id) && txLabel(tx, currency).toLowerCase().includes(search.toLowerCase()))
  const visible = rows.filter(row => status === 'all' || (status === 'review' ? row.review_required : status === 'settled' ? !row.review_required && row.remaining === 0 : !row.review_required && row.remaining > 0))
  return <div className="space-y-5"><div><div className="flex items-center gap-1"><h1 className="text-2xl font-bold">报销待收清单</h1>{scopeText && <DashboardHelp title="分析范围" text={scopeText}/>}</div><p className="mt-1 text-sm text-muted-foreground">只保存你确认的关联，不自动猜测报销，不修改原交易或官方预算。按交易原币分配。</p></div>
    {error ? <p role="alert" className="rounded-lg border p-3 text-sm text-destructive">{error}</p> : null}
    <div className="flex flex-wrap gap-3">{totals.map(([cur, total]) => <Card key={cur}><CardContent className="p-4"><p className="text-xs text-muted-foreground">累计待收 · {cur}</p><p className="mt-1 font-mono text-xl">{money(total, cur)}</p></CardContent></Card>)}<p className="self-center text-xs text-muted-foreground">需核对 {rows.filter(r => r.review_required).length} 项；异常关联不计入可靠待收合计。</p></div>
    <Card><CardHeader><CardTitle>登记一笔垫付</CardTitle><CardDescription>选择实际支出，再填写预计应收金额，可小于原支出。</CardDescription></CardHeader><CardContent className="space-y-3"><Input aria-label="搜索垫付支出" placeholder="搜索支出备注或日期" value={search} onChange={e => { setSearch(e.target.value); setExpense(''); setAmount('') }} /><select aria-label="选择垫付支出" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={expense} onChange={e => { const tx = transactions.find(x => x.id === e.target.value); setExpense(e.target.value); setAmount(tx ? Number(tx.amount).toFixed(2) : '') }}><option value="">选择垫付支出</option>{expenses.map(tx => <option value={tx.id} key={tx.id}>{txLabel(tx, currency)}</option>)}</select><div className="flex flex-wrap gap-2"><Input aria-label="应收报销金额" placeholder="应收金额（原币）" type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} className="min-w-0 flex-1" /><Input aria-label="报销备注" placeholder="报销项目／对象备注" maxLength={300} value={note} onChange={e => setNote(e.target.value)} className="min-w-0 flex-1" /><Button disabled={busy || loading || !expense || !(Number(amount) > 0)} onClick={() => void mutate(() => createSeanClaim(token, { ledger_id: ledgerId, expense_id: expense, amount, note }))}>登记待收</Button></div></CardContent></Card>
    <div className="flex flex-wrap gap-2">{[['pending', '待收'], ['settled', '已收齐'], ['review', '需核对'], ['all', '全部']].map(([value, label]) => <Button key={value} size="sm" variant={value === status ? 'default' : 'outline'} onClick={() => setStatus(value)}>{label}</Button>)}</div>
    {visible.length ? visible.map(row => <Card key={row.id}><CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle className="text-base"><RecordIcon kind="claim" />{row.note || row.expense_note || '垫付款'}</CardTitle><CardDescription>{row.expense_date ? new Date(row.expense_date).toLocaleDateString() : '支出已删除'} · {row.expense_note}</CardDescription></div><Button variant="ghost" size="sm" disabled={busy} onClick={() => void mutate(() => deleteSeanClaim(token, row.id))}>移出清单</Button></div></CardHeader><CardContent><div className="grid grid-cols-3 gap-2 text-sm"><span>应收<br />{money(row.amount, row.currency)}</span><span className="text-income">已关联到账<br />{money(row.received, row.currency)}</span><span>尚待收回<br />{money(row.remaining, row.currency)}</span></div>{row.review_required ? <p className="mt-3 text-sm text-destructive">原交易已删除、金额或币种已改变，需人工重新核对；不自动视为已结清。</p> : null}
      {row.receipts.map(r => <div key={r.id} className="mt-3 flex items-center justify-between gap-2 border-t pt-2 text-xs"><span><RecordIcon kind="income" />{r.note || '关联收入'} · {money(r.amount, row.currency)}{r.valid ? '' : ' · 需核对'}</span><Button size="sm" variant="ghost" disabled={busy} onClick={() => void mutate(() => deleteSeanReceipt(token, row.id, r.id))}>解除关联</Button></div>)}
      {!row.review_required && row.remaining > 0 ? <><Button className="mt-3" size="sm" variant="outline" disabled={busy} onClick={() => setExpanded(expanded === row.id ? null : row.id)}>关联到账收入</Button>{expanded === row.id ? <ReceiptForm row={row} transactions={transactions} currency={currency} busy={busy} onAdd={(income, allocated) => void mutate(() => addSeanReceipt(token, row.id, income, allocated))} /> : null}</> : null}
    </CardContent></Card>) : <p className="py-6 text-sm text-muted-foreground">当前筛选没有项目。移出清单和解除关联只影响云端登记，不删除原交易。</p>}
  </div>
}
