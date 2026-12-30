import { RecordIcon } from '../sean_shared/RecordIcon'
import type { InvestmentPosition } from '@beecount/api-client'
import { SeanLabelBadge } from '../../lib/SeanLabelBadge'
import { ReportHelp } from '../../lib/ReportHelp'
import { amount, gainColor, groupInvestments } from './format'

const columns = ['标签', '持仓数', '持仓成本', '市值', '市值占比', '卖出盈亏', '累计盈亏']

export function InvestmentOverview({ positions, onDetails }: {
  positions: InvestmentPosition[]
  onDetails?: (row: InvestmentPosition) => void
}) {
  const groups = groupInvestments(positions)
  const totals = groupInvestments(positions.map(row => ({ ...row, label: '' })))
  if (!totals.length) return onDetails ? <p className="text-sm text-muted-foreground">暂无符合条件的投资品种</p> : null
  return <>{totals.map(total => {
    const c = total.currency
    const metrics = [
      ['持仓市值', amount(total.market, c), ''],
      ['持仓成本', amount(total.cost, c), ''],
      ['累计盈亏', amount(total.gain, c), gainColor(total.gain)],
    ]
    function row(g: typeof total, footer = false) {
      const share = total.market && total.market > 0 && g.market != null
        ? (100 * g.market / total.market).toFixed(2) + '%' : '—'
      const cells = [g.count, amount(g.cost, c), amount(g.market, c), share,
        <span className={gainColor(g.realized)}>{amount(g.realized, c)}</span>,
        <span className={gainColor(g.gain)}>{amount(g.gain, c)}</span>]
      return <tr key={g.label} className={'grid grid-cols-2 gap-2 border-t p-3 lg:table-row ' + (footer ? 'bg-muted/50 font-semibold' : 'hover:bg-muted/20')}>
        <th scope="row" className="col-span-2 text-left font-medium lg:p-3">
          {footer ? '合计' : <details>
            <summary className="cursor-pointer"><SeanLabelBadge name={g.label === '未分类' ? null : g.label} /></summary>
            <div className="mt-2 grid gap-2">{positions.filter(p => p.currency === c && (p.label || '未分类') === g.label).map(p =>
              <button key={p.id} className="text-left text-xs underline underline-offset-4" onClick={() => onDetails?.(p)}><RecordIcon kind="investment" />{p.name} · 查看流水</button>)}</div>
          </details>}
        </th>
        {cells.map((value, i) => <td key={i} className="break-words lg:p-3 lg:text-right">
          <div className="text-xs text-muted-foreground lg:hidden">{columns[i+1]}</div>{value}
        </td>)}
      </tr>
    }
    return <section key={c} className="space-y-4 rounded-xl border bg-card p-4 tabular-nums md:p-5">
      <div className="flex items-center gap-2 text-sm font-medium">{c} · {total.count} 个持仓
        <ReportHelp label="汇总说明" text="按当前筛选、分币种统计。市值占比以筛选后的同币种总市值为基数。累计盈亏含清仓卖出盈亏、净分红和独立费用。账户核对仍按完整账户展示。" />
      </div>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {metrics.map(([title, value, color], i) => <div key={title} className={i ? 'md:border-l md:pl-5' : 'col-span-2 md:col-span-1'}>
          <dt className="text-xs text-muted-foreground">{title}</dt>
          <dd className={'mt-1 break-words text-lg font-semibold md:text-2xl ' + color}>{value}</dd>
        </div>)}
      </dl>
      {total.missing > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">{total.missing} 个品种待更新现价，暂不汇总市值、占比和累计盈亏。</p>}
      {onDetails && <>
        <h2 className="border-t pt-4 font-semibold">标签汇总 <span className="text-xs font-normal text-muted-foreground">展开标签查看流水</span></h2>
        <div className="rounded-lg border"><table className="block w-full text-sm lg:table">
          <thead className="hidden bg-muted/50 text-xs text-muted-foreground lg:table-header-group"><tr>{columns.map(name =>
            <th key={name} className="p-3 text-right first:text-left">{name}</th>)}</tr></thead>
          <tbody className="block lg:table-row-group">{groups.filter(g => g.currency === c).map(g => row(g))}</tbody>
          <tfoot className="block lg:table-footer-group">{row(total, true)}</tfoot>
        </table></div>
      </>}
    </section>
  })}</>
}
