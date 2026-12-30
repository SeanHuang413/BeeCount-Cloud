import { RecordIcon } from '../sean_shared/RecordIcon'
import { ReportHelp } from '../../lib/ReportHelp'
import { labelSections, share } from './summaryRows'
import type { SeanTermDeposit } from '@beecount/api-client'
import { Card, CardContent, CardHeader, CardTitle, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@beecount/ui'
import { financeMoney as money } from '../sean_finance/format'
import { labelKey, sortTermDeposits, summarizeLabels } from './labels'
import { maturityStyle } from './maturityStyle'
import { TermLabelBadge } from './TermLabelBadge'

export type LabelSelection = { id: string; name: string; currency: string }
export function TermLabelSummary({ items, onSelect }: { items: SeanTermDeposit[]; onSelect: (selection: LabelSelection) => void }) {
  const sections = labelSections(summarizeLabels(items))
  const columns = ['标签', '存续本金', '本金占比', '存续笔数', '已到期待处理', '30 天内到期']
  return <Card>
    <CardHeader>
      <CardTitle>按标签汇总 <ReportHelp label="标签汇总说明"
        text="仅统计当前筛选下的存续存单，包含已到期未处理的存单。本金占比按同币种存续本金合计计算。30 天内到期指未来 1–30 天，不含已到期存单。" /></CardTitle>
    </CardHeader>
    <CardContent className="space-y-5">
      {!sections.length && <p className="py-4 text-sm text-muted-foreground">当前筛选没有存续存单。</p>}
      {sections.map(section => {
        const { currency } = section
        function render(row: typeof section | typeof section.rows[number]) {
          const label = 'labelId' in row ? row : null
          const open = label ? () => onSelect({ id: label.labelId, name: label.name, currency }) : undefined
          const count = (value: number, color: string) => value ? <span className={color}>{value}</span>
            : label ? <span className="text-muted-foreground">—</span> : 0
          const percent = share(row.principal, section.principal)
          return <tr key={label?.labelId ?? 'total'} onClick={open}
            className={'grid grid-cols-3 items-center gap-2 rounded-lg border p-3 md:table-row md:border-0 ' +
              (label ? 'cursor-pointer hover:bg-muted/50' : 'bg-muted/60 font-semibold')}>
            <th scope="row" className="min-w-0 text-left md:px-3 md:py-3">
              {label ? <button className="max-w-full break-all text-left hover:underline"
                onClick={e => { e.stopPropagation(); open?.() }}>
                <TermLabelBadge name={label.labelId === 'unclassified' ? null : label.name} />
              </button> : '合计'}
            </th>
            <td className="col-span-2 break-words text-right font-medium md:px-3 md:py-3">
              {money(row.principal, currency)}
              <span className="ml-2 inline-block text-xs text-muted-foreground md:hidden">占比 {percent}</span>
            </td>
            <td className="hidden px-3 py-3 text-right md:table-cell">{percent}</td>
            {[row.count, count(row.due, 'text-red-600 dark:text-red-400'), count(row.soon, 'text-amber-700 dark:text-amber-400')].map((value, i) =>
              <td key={columns[i + 3]} className="text-xs md:px-3 md:py-3 md:text-right md:text-sm">
                <span className="mb-1 block text-muted-foreground md:hidden">{columns[i + 3]}</span>{value}
              </td>)}
          </tr>
        }
        return <section key={currency} className="space-y-2">
          <h3 className="text-sm font-semibold">{currency}</h3>
          <div className="md:overflow-hidden md:rounded-xl md:border">
            <table aria-label={currency + ' 标签汇总'} className="block w-full text-sm tabular-nums md:table">
              <thead className="hidden bg-muted/60 text-xs text-muted-foreground md:table-header-group">
                <tr>{columns.map(name => <th key={name} scope="col" className="whitespace-nowrap px-3 py-3 text-right font-medium first:text-left">{name}</th>)}</tr>
              </thead>
              <tbody className="grid gap-2 md:table-row-group md:divide-y">{section.rows.map(render)}</tbody>
              <tfoot className="mt-2 block md:table-footer-group md:border-t">{render(section)}</tfoot>
            </table>
          </div>
        </section>
      })}
    </CardContent>
  </Card>
}

export function TermLabelDetails({ selection, items, onClose }: { selection: LabelSelection | null; items: SeanTermDeposit[]; onClose: () => void }) {
  const rows = selection ? sortTermDeposits(items.filter(row => row.status === 'active' && labelKey(row) === selection.id && row.currency === selection.currency)) : []
  const total = summarizeLabels(rows)[0]
  return <Dialog open={Boolean(selection)} onOpenChange={open => { if (!open) onClose() }}><DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>{selection?.name} · {selection?.currency}</DialogTitle><DialogDescription>当前银行筛选下的存续存单，按到期优先级排列。</DialogDescription></DialogHeader>
    <p className="text-sm">存续本金 {money(total?.principal || 0, selection?.currency || 'CNY')} · {rows.length} 笔 · 已到期 {total?.due || 0} 笔 · 30 天内 {total?.soon || 0} 笔</p>
    <div className="space-y-3">{rows.map(row => <div key={row.id} className={`space-y-2 rounded-lg border p-3 text-sm ${maturityStyle(row).card}`}><div className="flex flex-wrap justify-between gap-2"><span className="font-medium"><RecordIcon kind="term" account={{ name: row.account_name, bank_name: row.bank_name, account_type: "bank_card" }} />{row.title}</span><span className="font-mono">{money(row.principal, row.currency)}</span></div><p className="text-xs text-muted-foreground">{row.bank_name} · {row.account_name}</p><TermLabelBadge name={row.label_name} /><p>起息 {row.start_date} · 到期 {row.maturity_date}</p><p className={maturityStyle(row).badge}>{row.days_remaining <= 0 ? '已到期，待确认' : `距到期 ${row.days_remaining} 天`} · 年利率 {row.annual_rate}%</p><p>预计利息 {row.expected_interest == null ? '待银行确认' : money(row.expected_interest, row.currency)} · 预计本息 {row.expected_total == null ? '待银行确认' : money(row.expected_total, row.currency)}</p>{row.review_required ? <p className="text-destructive">{row.review_reasons?.join('；') || '存单资料待核对'}</p> : null}</div>)}</div>
    {!rows.length ? <p className="text-sm text-muted-foreground">当前标签下没有存续存单。</p> : null}
  </DialogContent></Dialog>
}
