import { RecordIcon } from '../sean_shared/RecordIcon'
import { useState } from 'react'
import type { SeanTermDeposit } from '@beecount/api-client'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@beecount/ui'
import { MoreHorizontal } from 'lucide-react'
import { financeMoney as money } from '../sean_finance/format'
import { bankAccountLabel } from './bankAccountLabel'
import { termName } from './filters'
import { MobileRecordFields, MobileRecordToggle, MobileRecordToolbar, useMobileRecordExpansion } from '../../lib/MobileRecordDetails'
import { TermLabelBadge } from './TermLabelBadge'

export type TermListAction = 'edit' | 'renew' | 'withdraw' | 'early_withdraw' | 'cancel'
const endedNames = { active: '存续中', renewed: '已续存', withdrawn: '已支取', early_withdrawn: '已提前支取', cancelled: '已撤销' }
const endedStyles = {
  renewed: { surface: 'bg-blue-50/60 dark:bg-blue-950/20', badge: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300' },
  withdrawn: { surface: 'bg-teal-50/60 dark:bg-teal-950/20', badge: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300' },
  early_withdrawn: { surface: 'bg-violet-50/60 dark:bg-violet-950/20', badge: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300' },
  cancelled: { surface: 'bg-slate-100/60 dark:bg-slate-800/30', badge: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
} as const
const surface = (row: SeanTermDeposit) => row.status === 'active' ? '' : endedStyles[row.status].surface
function status(row: SeanTermDeposit) {
  if (row.status !== 'active') return endedNames[row.status]
  return row.due ? '已到期待处理' : row.days_remaining <= 30 ? `${row.days_remaining} 天后到期` : '存续中'
}
function statusColor(row: SeanTermDeposit) {
  if (row.status !== 'active') return `inline-block w-fit rounded-full px-2 py-0.5 font-medium ${endedStyles[row.status].badge}`
  return row.due ? 'text-destructive' : row.days_remaining <= 30 ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'
}

export function TermDepositList({ rows, busy, onAction, onHistory }: { rows: SeanTermDeposit[]; busy: boolean; onAction: (row: SeanTermDeposit, action: TermListAction) => void; onHistory: (id: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null)
  const expansion = useMobileRecordExpansion(rows.map(row => row.id))
  const detail = rows.find(r => r.id === selected)
  const act = (row: SeanTermDeposit, action: TermListAction) => { setSelected(null); onAction(row, action) }
  const history = (id: string) => { setSelected(null); onHistory(id) }
  const menu = (row: SeanTermDeposit, mobile = false) => <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" className="h-8 w-8 shrink-0 p-0" aria-label={`${row.title}的操作`} disabled={busy}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{!mobile ? <DropdownMenuItem onSelect={() => setSelected(row.id)}>查看存单详情</DropdownMenuItem> : null}{row.status === 'active' ? <><DropdownMenuItem onSelect={() => act(row, 'edit')}>编辑存单</DropdownMenuItem>{row.due ? <DropdownMenuItem disabled={row.review_required} onSelect={() => act(row, 'renew')}>到期续存＋追加</DropdownMenuItem> : null}<DropdownMenuItem onSelect={() => act(row, row.due ? 'withdraw' : 'early_withdraw')}>{row.due ? '本金转回活期' : '提前支取'}</DropdownMenuItem><DropdownMenuItem className="text-destructive" onSelect={() => act(row, 'cancel')}>撤销登记</DropdownMenuItem></> : null}{!mobile ? <DropdownMenuItem onSelect={() => history(row.id)}>操作历史</DropdownMenuItem> : null}{row.parent_id && !mobile ? <DropdownMenuItem onSelect={() => history(row.parent_id!)}>查看上一期</DropdownMenuItem> : null}</DropdownMenuContent></DropdownMenu>
  if (!rows.length) return <div className="rounded-xl border bg-card py-12 text-center text-sm text-muted-foreground">当前筛选没有存单</div>
  return <>
    <div className="hidden overflow-hidden rounded-xl border bg-card lg:block"><table className="w-full table-fixed text-sm"><caption className="sr-only">定期存单列表，点击名称查看完整资料</caption><thead className="border-b bg-muted/30 text-xs text-muted-foreground"><tr><th className="px-4 py-3 text-left font-medium">存单 / 银行账户</th><th className="w-[max(8.75rem,15%)] px-3 py-3 text-right font-medium">本金</th><th className="w-[max(7rem,11%)] whitespace-nowrap px-3 py-3 text-right font-medium">年利率 / 存期</th><th className="w-[max(8.125rem,13%)] px-3 py-3 text-right font-medium">预计利息</th><th className="w-[max(8.5rem,14%)] px-3 py-3 text-left font-medium">到期 / 起息</th><th className="w-[max(7.5rem,12%)] px-3 py-3 text-left font-medium">状态</th><th className="w-12"><span className="sr-only">操作</span></th></tr></thead><tbody className="divide-y">{rows.map(row => <tr key={row.id} className={`${surface(row)} hover:brightness-95 dark:hover:brightness-110`}><td className="min-w-0 px-4 py-3"><button className="block max-w-full truncate text-left font-medium hover:text-primary" title={row.title} onClick={() => setSelected(row.id)}>{row.title}</button><p className="mt-1 truncate text-xs text-muted-foreground" title={`${bankAccountLabel(row)} · ${row.label_name || '未分类'}`}><RecordIcon kind="account" account={{ name: row.account_name, bank_name: row.bank_name, account_type: 'bank_card' }} />{bankAccountLabel(row)} · {row.label_name || '未分类'}</p>{row.review_required ? <p className="mt-1 text-xs text-destructive">需核对：{row.review_reasons?.[0] || '存单资料异常'}</p> : null}</td><td className="px-3 py-3 text-right font-medium tabular-nums">{money(row.principal, row.currency)}</td><td className="px-3 py-3 text-right tabular-nums"><p>{row.annual_rate}%</p><p className="mt-1 text-xs text-muted-foreground">{termName(row.term_months)}</p></td><td className="px-3 py-3 text-right tabular-nums">{row.expected_interest == null ? <span className="text-xs text-amber-700 dark:text-amber-400">待银行确认</span> : money(row.expected_interest, row.currency)}</td><td className="px-3 py-3 text-xs tabular-nums"><p>{row.maturity_date}</p><p className="mt-1 text-muted-foreground">起 {row.start_date}</p></td><td className="px-3 py-3 text-xs"><span className={statusColor(row)}>{status(row)}</span></td><td className="pr-2 text-right">{menu(row)}</td></tr>)}</tbody></table></div>
    <div className="lg:hidden">
      <MobileRecordToolbar count={rows.length} allExpanded={expansion.allExpanded} onToggle={expansion.toggleAll} />
      <div className="divide-y overflow-hidden rounded-xl border bg-card">{rows.map(row => {
        const expanded = expansion.isExpanded(row.id), panelId = expansion.panelId(row.id)
        return <article key={row.id} className={`p-3 ${surface(row)}`}>
          <div className="mb-3 flex items-start gap-2"><div className="min-w-0 flex-1"><h3 className="break-words text-sm font-semibold">{row.title}</h3><p className="mt-1 break-words text-xs leading-5 text-muted-foreground"><RecordIcon kind="account" account={{ name: row.account_name, bank_name: row.bank_name, account_type: 'bank_card' }} />{bankAccountLabel(row)} · {row.currency}</p><p className={`mt-1 text-xs font-medium ${statusColor(row)}`}>{status(row)}</p></div>{row.status === 'active' ? menu(row, true) : null}</div>
          <MobileRecordFields fields={[
            { label: '本金', value: money(row.principal, row.currency) },
            { label: '年利率', value: `${row.annual_rate}%` },
            { label: '到期日', value: row.maturity_date },
            { label: '预计利息', value: row.expected_interest == null ? '待银行确认' : money(row.expected_interest, row.currency), className: row.expected_interest == null ? 'text-amber-700 dark:text-amber-400' : '' },
          ]} />
          {row.review_required ? <p className="mt-2 text-xs leading-5 text-destructive">需核对：{row.review_reasons?.join('；') || '存单资料异常'}</p> : null}
          <MobileRecordToggle expanded={expanded} panelId={panelId} onToggle={() => expansion.toggle(row.id)} />
          <div id={panelId} hidden={!expanded}>{expanded ? <div className="space-y-3 border-t pt-3">
            <MobileRecordFields fields={[
              { label: '起息日', value: row.start_date },
              { label: '存期', value: termName(row.term_months) },
              { label: '预计到期本息', value: row.expected_total == null ? '待银行确认' : money(row.expected_total, row.currency) },
              { label: '标签', value: row.label_name || '未分类' },
            ]} />
            <div><p className="text-xs text-muted-foreground">完整备注</p><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6">{row.note || '未填写备注'}</p></div>
            <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={() => history(row.id)}>查看操作历史</Button>{row.parent_id ? <Button type="button" size="sm" variant="ghost" onClick={() => history(row.parent_id!)}>查看上一期</Button> : null}</div>
          </div> : null}</div>
        </article>
      })}</div>
    </div>
    <Dialog open={!!detail} onOpenChange={open => { if (!open) setSelected(null) }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle className="break-words pr-6">{detail?.title}</DialogTitle><DialogDescription>{detail && <><RecordIcon kind="term" account={{ name: detail.account_name, bank_name: detail.bank_name, account_type: "bank_card" }} />{bankAccountLabel(detail)}</>} · {detail ? <span className={statusColor(detail)}>{status(detail)}</span> : ''}</DialogDescription></DialogHeader>{detail ? <div className="space-y-4 text-sm"><TermLabelBadge name={detail.label_name} /><dl className="grid grid-cols-2 gap-4">{[['本金', money(detail.principal, detail.currency)], ['年利率', `${detail.annual_rate}%`], ['起息日', detail.start_date], ['到期日', detail.maturity_date], ['存期', termName(detail.term_months)], ['预计利息', detail.expected_interest == null ? '待银行确认' : money(detail.expected_interest, detail.currency)], ['预计本息', detail.expected_total == null ? '待银行确认' : money(detail.expected_total, detail.currency)]].map(([name, value]) => <div key={name}><dt className="text-xs text-muted-foreground">{name}</dt><dd className="mt-1 font-medium tabular-nums">{value}</dd></div>)}</dl>{detail.review_required ? <p className="text-destructive">{detail.review_reasons?.join('；') || '需要核对'}</p> : null}{detail.note ? <p className="whitespace-pre-wrap break-words border-t pt-3 text-muted-foreground">{detail.note}</p> : null}<div className="flex flex-wrap gap-2 border-t pt-4">{detail.status === 'active' ? <><Button size="sm" variant="outline" disabled={busy} onClick={() => act(detail, 'edit')}>编辑存单</Button>{detail.due ? <Button size="sm" disabled={busy || detail.review_required} onClick={() => act(detail, 'renew')}>到期续存＋追加</Button> : null}<Button size="sm" variant="outline" disabled={busy} onClick={() => act(detail, detail.due ? 'withdraw' : 'early_withdraw')}>{detail.due ? '本金转回活期' : '提前支取'}</Button></> : null}<Button size="sm" variant="ghost" onClick={() => history(detail.id)}>操作历史</Button></div></div> : null}</DialogContent></Dialog>
  </>
}
