import { useState } from 'react'
import type { SeanTermDeposit } from '@beecount/api-client'
import { Card, CardHeader, CardTitle, CardContent, CardDescription, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@beecount/ui'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { financeMoney as money } from '../sean_finance/format'
import { maturityDistribution, maturityWindow } from './reports'

export function TermMaturityDistribution({ items }: { items: SeanTermDeposit[] }) {
  const [currency, setCurrency] = useState('CNY'), [detail, setDetail] = useState<{ month: string; items: SeanTermDeposit[] } | null>(null)
  const today = new Date().toLocaleDateString('sv-SE')
  const period = maturityWindow(today)
  const groups = maturityDistribution(items, today), selected = groups.find(g => g.currency === currency) || groups[0]
  const overdue = items.filter(r => r.status === 'active' && r.maturity_date < today)
  return <Card><CardHeader><div className="flex flex-wrap justify-between gap-2"><CardTitle>未来 12 个月到期分布</CardTitle>{groups.length ? <select aria-label="到期分布币种" className="rounded-md border bg-background p-2 text-sm" value={selected?.currency} onChange={e => setCurrency(e.target.value)}>{groups.map(g => <option key={g.currency}>{g.currency}</option>)}</select> : null}</div><CardDescription>{period.start} 至 {period.end}，按当前银行和标签筛选；本金与预计利息分别列示，不代表已到账资金。</CardDescription></CardHeader><CardContent className="space-y-4">
    {overdue.length ? <p className="text-sm text-destructive">另有 {overdue.length} 张此前已到期存单待处理，未混入未来到期分布。</p> : null}
    {selected ? <><div className="h-64"><ResponsiveContainer><BarChart data={selected.months}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" /><YAxis width={80} /><Tooltip /><Bar dataKey="principal" name={`到期本金（${selected.currency}）`} fill="#3b82f6" /></BarChart></ResponsiveContainer></div><div className="grid grid-cols-2 gap-3 xl:grid-cols-3">{selected.months.map(row => <button key={row.month} className="rounded-lg border p-3 text-left text-sm hover:bg-muted/40" onClick={() => setDetail(row)}><strong>{row.month}</strong><p>本金 {money(row.principal, selected.currency)}</p><p>预计利息 {row.unconfirmed ? '待确认' : money(row.interest, selected.currency)}</p><p>{row.items.length} 张存单{row.unconfirmed ? ` · ${row.unconfirmed} 张利息待确认` : ''}{row.review ? ` · ${row.review} 张需核对` : ''}</p></button>)}</div></> : <p className="text-sm text-muted-foreground">当前筛选暂无存续存单。</p>}
  </CardContent><Dialog open={!!detail} onOpenChange={open => { if (!open) setDetail(null) }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{detail?.month} 到期存单</DialogTitle><DialogDescription>仅展示已登记存续存单，不自动续存或支取。</DialogDescription></DialogHeader>{detail?.items.map(r => <div key={r.id} className="rounded-lg border p-3 text-sm"><strong>{r.title} · {r.bank_name}</strong><p>{r.maturity_date} · 本金 {money(r.principal, r.currency)}</p><p>预计利息 {r.expected_interest == null ? '待确认' : money(r.expected_interest, r.currency)}</p>{r.review_required ? <p className="text-destructive">{r.review_reasons?.join('；') || '需要核对'}</p> : null}</div>)}{!detail?.items.length ? <p className="text-sm">本月没有到期存单。</p> : null}</DialogContent></Dialog></Card>
}
