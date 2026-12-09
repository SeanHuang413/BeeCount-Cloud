import { useState } from 'react'
import type { InvestmentPosition, InvestmentTrade } from '@beecount/api-client'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@beecount/ui'
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { actionNames, amount, tradeActionColors, units } from './format'
import { MobileRecordFields, MobileRecordToggle, MobileRecordToolbar, useMobileRecordExpansion } from '../../lib/MobileRecordDetails'
import { SeanLabelBadge } from '../../lib/SeanLabelBadge'

type Props = { rows: InvestmentTrade[]; positions: InvestmentPosition[]; busy?: boolean; compact?: boolean; onEdit?: (row: InvestmentTrade) => void; onDelete?: (row: InvestmentTrade) => void }
const isPriced = (row: InvestmentTrade) => ['buy', 'sell', 'rights'].includes(row.action)
const isShareChange = (row: InvestmentTrade) => row.action === 'bonus' || row.action === 'split'
const quote = (value: number, currency: string) => { try { return new Intl.NumberFormat('zh-CN', { style: 'currency', currency, maximumFractionDigits: 8 }).format(value) } catch { return `${units(value)} ${currency}` } }

export function InvestmentTradeList({ rows, positions, busy = false, compact = false, onEdit, onDelete }: Props) {
  const [detail, setDetail] = useState<InvestmentTrade | null>(null)
  const expansion = useMobileRecordExpansion(rows.map(row => row.id))
  const byId = new Map(positions.map(p => [p.id, p]))
  const detailsPosition = detail ? byId.get(detail.position_id) : null
  const type = (row: InvestmentTrade) => <span className={`inline-flex whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium ${tradeActionColors[row.action]}`}>{actionNames[row.action]}</span>
  const value = (row: InvestmentTrade, currency: string) => isShareChange(row) ? '—' : isPriced(row) ? quote(row.unit_price, currency) : amount(row.cash_amount, currency)
  const valueLabel = (row: InvestmentTrade) => isShareChange(row) ? '无现金变动' : isPriced(row) ? '单价' : row.action === 'fee' ? '费用' : row.action === 'reinvest' ? '再投分红' : '分红'
  const quantity = (row: InvestmentTrade) => isPriced(row) || row.action === 'reinvest' || isShareChange(row) ? units(row.quantity) : '—'
  const actions = (row: InvestmentTrade) => !onEdit && !onDelete ? null : <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" className="h-8 w-8 shrink-0 p-0" aria-label={`${byId.get(row.position_id)?.name || '投资交易'}的操作`} disabled={busy}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{onEdit ? <DropdownMenuItem onSelect={() => onEdit(row)}><Pencil className="mr-2 h-3.5 w-3.5" />编辑交易</DropdownMenuItem> : null}{onDelete ? <DropdownMenuItem className="text-destructive" onSelect={() => onDelete(row)}><Trash2 className="mr-2 h-3.5 w-3.5" />删除登记</DropdownMenuItem> : null}</DropdownMenuContent></DropdownMenu>
  if (!rows.length) return <div className="rounded-xl border bg-card px-4 py-12 text-center text-sm text-muted-foreground">当前筛选没有交易记录</div>
  return <>
    {!compact ? <div className="hidden overflow-hidden rounded-xl border bg-card lg:block"><table className="w-full table-fixed text-sm"><caption className="sr-only">投资交易记录，点击品种名称查看完整明细</caption><thead className="border-b bg-muted/30 text-xs text-muted-foreground"><tr><th className="w-[132px] px-4 py-3 text-left font-medium">交易时间</th><th className="px-3 py-3 text-left font-medium">投资品种 / 账户</th><th className="w-[88px] px-2 py-3 text-left font-medium">类型</th><th className="w-[110px] px-3 py-3 text-right font-medium">数量</th><th className="w-[170px] px-4 py-3 text-right font-medium">单价 / 金额</th>{onEdit || onDelete ? <th className="w-12 py-3"><span className="sr-only">操作</span></th> : null}</tr></thead><tbody className="divide-y">{rows.map(row => {
      const p = byId.get(row.position_id), currency = p?.currency || 'CNY', when = new Date(row.happened_at)
      return <tr key={row.id} className="align-middle transition-colors hover:bg-muted/25"><td className="px-4 py-3 text-xs tabular-nums"><time dateTime={row.happened_at}>{when.toLocaleDateString('sv-SE')}<span className="mt-1 block text-muted-foreground">{when.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span></time></td><td className="min-w-0 px-3 py-3"><button className="block max-w-full truncate text-left font-medium hover:text-primary focus-visible:outline-primary" title={p?.name} onClick={() => setDetail(row)}>{p?.name || '投资品种'}</button><p className="mt-1 truncate text-xs text-muted-foreground" title={`${p?.account_name || ''} · ${p?.label || '未分类'}${row.note ? ` · ${row.note}` : ''}`}>{p?.account_name || '原账户'} · {p?.label || '未分类'}{row.note ? ` · ${row.note}` : ''}</p></td><td className="px-2 py-3">{type(row)}</td><td className="px-3 py-3 text-right font-medium tabular-nums">{quantity(row)}{row.action === 'split' ? <span className="mt-1 block text-[11px] font-normal text-muted-foreground">变动后总份额</span> : null}</td><td className="px-4 py-3 text-right tabular-nums"><span className="text-[11px] text-muted-foreground">{valueLabel(row)} </span><span className="font-medium">{value(row, currency)}</span>{row.fee > 0 ? <span className="mt-1 block text-xs text-muted-foreground">扣费 {amount(row.fee, currency)}</span> : null}</td>{onEdit || onDelete ? <td className="pr-2 text-right">{actions(row)}</td> : null}</tr>
    })}</tbody></table></div> : null}
    <div className={compact ? '' : 'lg:hidden'}>
      <MobileRecordToolbar count={rows.length} allExpanded={expansion.allExpanded} onToggle={expansion.toggleAll} />
      <div className="divide-y overflow-hidden rounded-xl border bg-card">{rows.map(row => {
        const p = byId.get(row.position_id), currency = p?.currency || 'CNY'
        const expanded = expansion.isExpanded(row.id), panelId = expansion.panelId(row.id)
        return <article key={row.id} className="p-3">
          <div className="mb-3 flex items-start gap-2"><div className="min-w-0 flex-1"><div className="flex items-start gap-2">{type(row)}<h3 className="min-w-0 break-words text-sm font-semibold">{p?.name || '投资品种'}</h3></div><time dateTime={row.happened_at} className="mt-1.5 block text-xs text-muted-foreground">{new Date(row.happened_at).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</time><p className="mt-1 break-words text-xs leading-5 text-muted-foreground">{p?.account_name || '原账户'} · {currency}</p></div>{actions(row)}</div>
          <MobileRecordFields fields={[
            { label: row.action === 'split' ? '变动后总份额' : row.action === 'bonus' || row.action === 'reinvest' ? '增加份额' : '数量', value: quantity(row) },
            { label: valueLabel(row), value: value(row, currency) },
            { label: '手续费及税费', value: amount(row.fee, currency) },
            { label: '标签', value: p?.label || '未分类' },
          ]} />
          {row.note && !expanded ? <p className="mt-2 line-clamp-1 text-xs leading-5 text-muted-foreground">备注：{row.note}</p> : null}
          <MobileRecordToggle expanded={expanded} panelId={panelId} onToggle={() => expansion.toggle(row.id)} />
          <div id={panelId} hidden={!expanded}>{expanded ? <div className="space-y-3 border-t pt-3 text-sm">
            <MobileRecordFields fields={[{ label: '投资代码', value: p?.code || '未填写' }, { label: '精确时间', value: new Date(row.happened_at).toLocaleString() }]} />
            <div><p className="text-xs text-muted-foreground">完整备注</p><p className="mt-1 whitespace-pre-wrap break-words leading-6">{row.note || '未填写备注'}</p></div>
          </div> : null}</div>
        </article>
      })}</div>
    </div>
    <Dialog open={!!detail} onOpenChange={open => { if (!open) setDetail(null) }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{detailsPosition?.name || '投资交易'} · {detail ? actionNames[detail.action] : ''}</DialogTitle><DialogDescription>{detail ? new Date(detail.happened_at).toLocaleString() : ''} · {detailsPosition?.account_name} · {detailsPosition?.currency || 'CNY'}</DialogDescription></DialogHeader>{detail ? <div className="space-y-4 text-sm"><SeanLabelBadge name={detailsPosition?.label} /><dl className="grid grid-cols-2 gap-4"><div><dt className="text-xs text-muted-foreground">{detail.action === 'split' ? '变动后总份额' : '数量'}</dt><dd className="mt-1 font-medium tabular-nums">{quantity(detail)}</dd></div><div><dt className="text-xs text-muted-foreground">{valueLabel(detail)}</dt><dd className="mt-1 font-medium tabular-nums">{value(detail, detailsPosition?.currency || 'CNY')}</dd></div><div><dt className="text-xs text-muted-foreground">手续费及税费</dt><dd className="mt-1 tabular-nums">{amount(detail.fee, detailsPosition?.currency || 'CNY')}</dd></div></dl><div className="border-t pt-3"><p className="text-xs text-muted-foreground">备注</p><p className="mt-1 whitespace-pre-wrap break-words">{detail.note || '未填写备注'}</p></div></div> : null}</DialogContent></Dialog>
  </>
}
