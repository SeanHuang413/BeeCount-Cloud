import { useEffect, useState } from 'react'
import { fetchSeanTermInterest, type SeanTermInterest } from '@beecount/api-client'
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@beecount/ui'
import { financeMoney as money } from '../sean_finance/format'
import { summarizeInterest } from './reports'

export function TermInterestReport({ token, refresh, bank, labelId }: { token: string; refresh: string; bank: string; labelId: string }) {
  const [items, setItems] = useState<SeanTermInterest[]>([]), [error, setError] = useState(''), [updated, setUpdated] = useState('')
  const [year, setYear] = useState(String(new Date().getFullYear())), [detail, setDetail] = useState<string | null>(null), [retry, setRetry] = useState(0)
  useEffect(() => {
    let live = true; setItems([]); setError(''); setUpdated('')
    fetchSeanTermInterest(token).then(data => { if (live) { setItems(data.items); setUpdated(data.as_of) } }).catch(e => { if (live) setError(e instanceof Error ? e.message : '利息统计读取失败') })
    return () => { live = false }
  }, [token, refresh, retry])
  const years = [...new Set([String(new Date().getFullYear()), ...items.flatMap(r => r.date ? [r.date.slice(0, 4)] : [])])].sort().reverse()
  const filtered = items.filter(r => (bank === 'all' || r.bank_name === bank) && (labelId === 'all' || (labelId === 'unclassified' ? !r.label_id : r.label_id === labelId)))
  const selected = filtered.filter(r => r.date && (year === 'all' || r.date.startsWith(year + '-')))
  const totals = summarizeInterest(selected), undated = filtered.filter(r => !r.date)
  const statusName = (status: string) => status === 'matched' ? '关联收入已核对' : status === 'manual' ? '手动确认到账（未关联核验）' : '关联收入需核对，未计入可靠合计'
  return <Card><CardHeader><div className="flex flex-wrap justify-between gap-2"><CardTitle>实际利息收入统计</CardTitle><select aria-label="利息到账年份" className="rounded-md border bg-background p-2 text-sm" value={year} onChange={e => setYear(e.target.value)}><option value="all">全部年份</option>{years.map(y => <option key={y}>{y}</option>)}</select></div><CardDescription>按实际到账日期统计本系统处理的存单，跟随银行和标签筛选；续存利息只计一次。不包含未登记的银行利息。</CardDescription></CardHeader><CardContent className="space-y-3">
    {error ? <p role="alert" className="text-sm text-destructive">{error} <Button variant="outline" size="sm" onClick={() => setRetry(r => r + 1)}>重试</Button></p> : null}
    {updated ? <p className="text-xs text-muted-foreground">本期间 {selected.length} 笔 · 更新 {new Date(updated).toLocaleString()}</p> : null}
    <div className="grid gap-3 sm:grid-cols-2">{totals.map(t => <div key={t.currency} className="rounded-lg border p-3 text-sm"><strong>{t.currency}</strong><p>关联收入已核对 <span className="text-income">{money(t.matched, t.currency)}</span></p><p>手动确认到账 <span className="text-income">{money(t.manual, t.currency)}</span></p>{t.review ? <p className="text-destructive">{t.review} 笔关联收入需核对，单独列示</p> : null}</div>)}</div>
    {!selected.length && updated ? <p className="text-sm text-muted-foreground">所选期间暂无已登记的实际利息。</p> : null}
    {[...new Set(selected.map(r => r.bank_name))].map(name => <div key={name} className="rounded-lg border p-3 text-sm"><strong>{name}</strong>{summarizeInterest(selected.filter(r => r.bank_name === name)).map(t => <p key={t.currency}>{t.currency} · 已核对 {money(t.matched, t.currency)} · 手动确认 {money(t.manual, t.currency)}</p>)}</div>)}
    {selected.length ? <Button variant="outline" onClick={() => setDetail('dated')}>查看 {selected.length} 笔到账明细</Button> : null}
    {undated.length ? <p className="text-sm text-amber-700 dark:text-amber-400">{undated.length} 笔旧手动登记未保存到账日期，不纳入年度统计。<Button variant="ghost" size="sm" onClick={() => setDetail('undated')}>查看记录</Button></p> : null}
  </CardContent><Dialog open={!!detail} onOpenChange={open => { if (!open) setDetail(null) }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>定期实际利息明细</DialogTitle><DialogDescription>关联记录被修改或删除时保留处理历史，金额待核对，不自动补记收入。</DialogDescription></DialogHeader>{(detail === 'undated' ? undated : selected).map(r => <div key={r.id} className="space-y-1 rounded-lg border p-3 text-sm"><strong>{r.title} · {money(r.amount, r.currency)}</strong><p>{r.date || '到账日期未知'} · {r.bank_name} · {r.label_name || '未分类'}</p><p>{statusName(r.status)}</p>{r.reasons.length ? <p className="text-destructive">{r.reasons.join('；')}</p> : null}{r.transaction_id ? <p className="break-all text-xs text-muted-foreground">关联交易 {r.transaction_id}</p> : null}</div>)}</DialogContent></Dialog></Card>
}
