import type { SeanTermDeposit } from '@beecount/api-client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@beecount/ui'
import { financeMoney as money } from '../sean_finance/format'
import { labelKey, sortTermDeposits, summarizeLabels } from './labels'
import { maturityStyle } from './maturityStyle'
import { TermLabelBadge } from './TermLabelBadge'

export type LabelSelection = { id: string; name: string; currency: string }
export function TermLabelSummary({ items, onSelect }: { items: SeanTermDeposit[]; onSelect: (selection: LabelSelection) => void }) {
  const groups = summarizeLabels(items)
  const select = (row: typeof groups[number]) => onSelect({ id: row.labelId, name: row.name, currency: row.currency })
  return <Card><CardHeader><CardTitle>按标签汇总</CardTitle><CardDescription>仅统计存续存单，到期未处理的仍计入。30 天内到期指未来 1–30 天，与已到期笔数分开计算；不同币种分别汇总。</CardDescription></CardHeader><CardContent>
    <div className="hidden md:block"><table className="w-full text-left text-sm"><thead className="border-b text-muted-foreground"><tr><th className="py-3">标签</th><th>存续本金</th><th>存续笔数</th><th>已到期待处理</th><th>30 天内到期</th></tr></thead><tbody>{groups.map(row => <tr key={`${row.labelId}:${row.currency}`} className="border-b"><td className="py-3"><button className="max-w-xs break-all text-left font-medium text-primary hover:underline" onClick={() => select(row)}><TermLabelBadge name={row.labelId === 'unclassified' ? null : row.name} /> <span className="text-muted-foreground">{row.currency}</span></button></td><td className="font-mono">{money(row.principal, row.currency)}</td><td>{row.count}</td><td className={row.due ? 'text-red-600 dark:text-red-400' : ''}>{row.due}</td><td className={row.soon ? 'text-amber-700 dark:text-amber-400' : ''}>{row.soon}</td></tr>)}</tbody></table></div>
    <div className="space-y-3 md:hidden">{groups.map(row => <button key={`${row.labelId}:${row.currency}`} className="block w-full space-y-3 rounded-lg border p-3 text-left text-sm" onClick={() => select(row)}><div className="flex flex-wrap justify-between gap-2"><span className="break-all font-medium text-primary"><TermLabelBadge name={row.labelId === 'unclassified' ? null : row.name} /> <span className="text-muted-foreground">{row.currency}</span></span><span className="font-mono">{money(row.principal, row.currency)}</span></div><div className="grid grid-cols-3 gap-2 text-xs"><span>存续 {row.count} 笔</span><span className={row.due ? 'text-red-600 dark:text-red-400' : ''}>已到期 {row.due} 笔</span><span className={row.soon ? 'text-amber-700 dark:text-amber-400' : ''}>30 天内 {row.soon} 笔</span></div></button>)}</div>
    {!groups.length ? <p className="py-4 text-sm text-muted-foreground">当前筛选没有存续存单。</p> : null}
  </CardContent></Card>
}

export function TermLabelDetails({ selection, items, onClose }: { selection: LabelSelection | null; items: SeanTermDeposit[]; onClose: () => void }) {
  const rows = selection ? sortTermDeposits(items.filter(row => row.status === 'active' && labelKey(row) === selection.id && row.currency === selection.currency)) : []
  const total = summarizeLabels(rows)[0]
  return <Dialog open={Boolean(selection)} onOpenChange={open => { if (!open) onClose() }}><DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>{selection?.name} · {selection?.currency}</DialogTitle><DialogDescription>当前银行筛选下的存续存单，按到期优先级排列。</DialogDescription></DialogHeader>
    <p className="text-sm">存续本金 {money(total?.principal || 0, selection?.currency || 'CNY')} · {rows.length} 笔 · 已到期 {total?.due || 0} 笔 · 30 天内 {total?.soon || 0} 笔</p>
    <div className="space-y-3">{rows.map(row => <div key={row.id} className={`space-y-2 rounded-lg border p-3 text-sm ${maturityStyle(row).card}`}><div className="flex flex-wrap justify-between gap-2"><span className="font-medium">{row.title}</span><span className="font-mono">{money(row.principal, row.currency)}</span></div><p className="text-xs text-muted-foreground">{row.bank_name} · {row.account_name}</p><TermLabelBadge name={row.label_name} /><p>起息 {row.start_date} · 到期 {row.maturity_date}</p><p className={maturityStyle(row).badge}>{row.days_remaining <= 0 ? '已到期，待确认' : `距到期 ${row.days_remaining} 天`} · 年利率 {row.annual_rate}%</p><p>预计利息 {row.expected_interest == null ? '待银行确认' : money(row.expected_interest, row.currency)} · 预计本息 {row.expected_total == null ? '待银行确认' : money(row.expected_total, row.currency)}</p>{row.review_required ? <p className="text-destructive">{row.review_reasons?.join('；') || '存单资料待核对'}</p> : null}</div>)}</div>
    {!rows.length ? <p className="text-sm text-muted-foreground">当前标签下没有存续存单。</p> : null}
  </DialogContent></Dialog>
}
