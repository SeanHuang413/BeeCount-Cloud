import type { SeanTermInterest as Entry } from '@beecount/api-client'
import { financeMoney } from '../sean_finance/format'
import { bankAccountLabel } from './bankAccountLabel'
import { share } from './summaryRows'
import type { InterestGroup } from './interestView'

type Props = { group: InterestGroup; year: string; show: (title: string, items: Entry[]) => void }

export function InterestBreakdown({ group: g, year, show }: Props) {
  const money = (v: number) => financeMoney(v, g.currency)
  const metrics = [
    { label: '累计到账利息', amount: g.total, rows: g.items },
    { label: '关联收入已核对', amount: g.matched, rows: g.matchedRows },
    { label: '手动确认到账', amount: g.manual, rows: g.manualRows },
  ]
  const peak = Math.max(...g.months.map(m => m.total), 0.01)
  const labels = ['到账笔数', '已核对', '手动确认', '到账合计', '占比']
  function bankRow(name: string, row: InterestGroup | InterestGroup['banks'][number], key: string, total = false) {
    const open = () => show(name + ' · ' + g.currency, row.items)
    return <tr key={key} onClick={open} className={'grid cursor-pointer grid-cols-2 gap-2 rounded-lg border p-3 hover:bg-muted/60 lg:table-row lg:border-0 ' +
      (total ? 'bg-muted/50 font-semibold' : '')}>
      <th scope="row" className="col-span-2 text-left lg:px-4 lg:py-3">
        <button className="text-left font-medium hover:underline [overflow-wrap:anywhere]" onClick={e => { e.stopPropagation(); open() }}>{name} ›</button>
      </th>
      {[row.items.length + ' 笔', money(row.matched), money(row.manual), money(row.total), share(row.total, g.total)].map((value, i) =>
        <td key={labels[i]} className={'min-w-0 [overflow-wrap:anywhere] lg:px-3 lg:py-3 lg:text-right ' +
          (i === 0 ? 'col-span-2 flex justify-between lg:table-cell' : i === 3 ? 'font-semibold text-income' : '')}>
          <span className="block text-xs font-normal text-muted-foreground lg:hidden">{labels[i]}</span>{value}
        </td>)}
    </tr>
  }
  return <section className="space-y-5 border-t pt-4 first:border-0 first:pt-0">
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-4">
      {metrics.map(({ label, amount, rows }, i) => <button key={label} disabled={!rows.length}
        onClick={() => show(label + ' · ' + g.currency, rows)}
        className={'min-w-0 rounded-xl border p-3 text-left enabled:hover:border-primary sm:p-4 ' +
          (i === 0 ? 'col-span-2 bg-muted/40 sm:col-span-1' : '')}>
        <span className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground sm:text-sm">
          {label}<small className="text-xs">{g.currency}</small>
        </span>
        <strong className="my-1 block break-words text-lg tabular-nums text-income sm:text-2xl">{money(amount)}</strong>
        <span className="text-xs text-muted-foreground">{rows.length} 笔{rows.length ? ' · 查看明细 ›' : ''}</span>
      </button>)}
    </div>
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">月度利息到账趋势 <span className="text-xs font-normal text-muted-foreground">{year === 'all' ? '跨年按月份合计' : year + ' 年'} · {g.currency}</span></h3>
        <div className="flex gap-3 text-xs text-muted-foreground">
          <span><span className="text-teal-600">●</span> 已核对</span><span><span className="text-blue-500">●</span> 手动确认</span>
        </div>
      </div>
      <div className="grid grid-cols-12 gap-0.5 rounded-lg bg-muted/20 px-1 py-3 sm:gap-2 sm:px-3">
        {g.months.map((m, i) => {
          const title = (i + 1) + ' 月 · ' + money(m.total) + ' · ' + m.items.length + ' 笔'
          return <button key={i} title={title} aria-label={title} disabled={!m.items.length}
            onClick={() => show(title, m.items)} className="flex min-w-0 flex-col items-center rounded-md enabled:hover:bg-muted">
            <span className="hidden text-xs tabular-nums lg:block">{m.total ? m.total.toLocaleString('zh-CN', { notation: 'compact', maximumFractionDigits: 2 }) : '0'}</span>
            <span className="flex h-28 w-full flex-col items-center justify-end border-b sm:h-36">
              <span className="w-3/5 max-w-10 bg-blue-500" style={{ height: 100 * m.manual / peak + '%' }} />
              <span className="w-3/5 max-w-10 bg-teal-600" style={{ height: 100 * m.matched / peak + '%' }} />
            </span>
            <span className="mt-1 text-xs text-muted-foreground">{i + 1}<span className="hidden sm:inline">月</span></span>
          </button>
        })}
      </div>
      <p className="text-xs text-muted-foreground lg:hidden">最高单月 {money(peak)} · 点按有到账的月份查看明细</p>
    </div>
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">银行利息汇总 · {g.currency}</h3>
        <span className="text-xs text-muted-foreground">按银行和账户名称归集 · 占比按同币种到账合计计算</span>
      </div>
      <div className="lg:overflow-hidden lg:rounded-lg lg:border">
        <table aria-label={'银行利息汇总 ' + g.currency} className="block w-full text-sm tabular-nums lg:table">
          <thead className="hidden bg-muted/60 text-xs text-muted-foreground lg:table-header-group">
            <tr><th className="px-4 py-3 text-left">银行账户</th>{labels.map(label => <th key={label} className="whitespace-nowrap px-3 py-3 text-right font-medium">{label}</th>)}</tr>
          </thead>
          <tbody className="grid gap-2 lg:table-row-group lg:divide-y">
            {g.banks.map(b => bankRow(bankAccountLabel(b.items[0]), b, b.key))}
          </tbody>
          <tfoot className="mt-2 block lg:table-footer-group lg:border-t">{bankRow('合计', g, 'total', true)}</tfoot>
        </table>
      </div>
    </div>
  </section>
}
