import { useState } from 'react'
import type { InvestmentPosition } from '@beecount/api-client'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@beecount/ui'
import { MoreHorizontal } from 'lucide-react'
import { InvestmentGoals } from './InvestmentGoals'
import { amount, gainColor, units } from './format'
import { kindName } from './kinds'
import { positionPerformance, positionPerformanceHelp } from './positionPerformance'
import { ReportHelp } from '../../lib/ReportHelp'
import { MobileRecordFields, MobileRecordToggle, MobileRecordToolbar, useMobileRecordExpansion } from '../../lib/MobileRecordDetails'
import { SeanLabelBadge } from '../../lib/SeanLabelBadge'

type Props = { rows: InvestmentPosition[]; busy: boolean; onEdit: (row: InvestmentPosition) => void; onGoals: (row: InvestmentPosition) => void; onTrade: (row: InvestmentPosition) => void; onDetails: (row: InvestmentPosition) => void }

export function InvestmentPositionList({ rows, busy, onEdit, onGoals, onTrade, onDetails }: Props) {
  const [selected, setSelected] = useState<string | null>(null)
  const expansion = useMobileRecordExpansion(rows.map(row => row.id))
  const detail = rows.find(row => row.id === selected)
  const detailPerformance = detail ? positionPerformance(detail) : null
  const act = (callback: (row: InvestmentPosition) => void, row: InvestmentPosition) => { setSelected(null); callback(row) }
  const goal = (row: InvestmentPosition) => <span className="space-y-1 text-xs text-muted-foreground">{row.goal_progress?.amount ? <span className="block">金额 {row.goal_progress.amount.percent}%</span> : null}{row.goal_progress?.quantity ? <span className="block">份额 {row.goal_progress.quantity.percent}%</span> : null}{!row.goal_progress?.amount && !row.goal_progress?.quantity ? '未设置' : null}</span>
  const menu = (row: InvestmentPosition, mobile = false) => <DropdownMenu><DropdownMenuTrigger asChild><Button className="h-8 w-8 shrink-0 p-0" variant="ghost" aria-label={`${row.name}的操作`} disabled={busy}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem disabled={row.review_required} onSelect={() => act(onEdit, row)}>更新现价／资料</DropdownMenuItem><DropdownMenuItem disabled={row.review_required} onSelect={() => act(onTrade, row)}>登记交易</DropdownMenuItem><DropdownMenuItem disabled={row.review_required} onSelect={() => act(onGoals, row)}>设置持仓目标</DropdownMenuItem>{!mobile ? <DropdownMenuItem onSelect={() => act(onDetails, row)}>交易明细</DropdownMenuItem> : null}</DropdownMenuContent></DropdownMenu>
  if (!rows.length) return <div className="rounded-xl border bg-card py-12 text-center text-sm text-muted-foreground">当前筛选暂无品种</div>
  return <>
    <div className="flex items-center justify-end gap-1 text-xs text-muted-foreground">累计盈亏口径<ReportHelp label="累计盈亏与摊薄成本说明" text={positionPerformanceHelp} /></div>
    <div className="hidden overflow-hidden rounded-xl border bg-card xl:block"><table className="w-full table-fixed text-sm"><caption className="sr-only">投资持仓，点击品种名称查看完整资料与目标</caption><thead className="border-b bg-muted/30 text-xs text-muted-foreground"><tr><th className="px-4 py-3 text-left font-medium">品种 / 账户</th><th className="w-[108px] px-3 py-3 text-right font-medium">持有数量</th><th className="w-[145px] px-3 py-3 text-right font-medium">摊薄成本 / 成本价</th><th className="w-[145px] px-3 py-3 text-right font-medium">市值 / 现价</th><th className="w-[140px] px-3 py-3 text-right font-medium">累计盈亏 / 比例</th><th className="w-[112px] px-3 py-3 text-right font-medium">累计分红</th><th className="w-[100px] px-3 py-3 text-right font-medium">持仓目标</th><th className="w-12"><span className="sr-only">操作</span></th></tr></thead><tbody className="divide-y">{rows.map(row => { const performance = positionPerformance(row); return <tr key={row.id} className="hover:bg-muted/25"><td className="min-w-0 px-4 py-3"><button className="block max-w-full truncate text-left font-medium hover:text-primary" onClick={() => setSelected(row.id)} title={row.name}>{row.name}</button><p className="mt-1 truncate text-xs text-muted-foreground" title={`${row.account_name} · ${row.label || '未分类'}`}>{row.code ? `${row.code} · ` : ''}{row.account_name} · {kindName(row.kind)} · {row.currency}{row.label ? ` · ${row.label}` : ''}</p>{row.review_required ? <p className="mt-1 text-xs text-destructive">关联账户需核对</p> : null}</td><td className="px-3 py-3 text-right tabular-nums">{units(row.quantity)}</td><td className="px-3 py-3 text-right tabular-nums"><p>{amount(performance.dilutedCost, row.currency)}</p><p className="mt-1 text-xs text-muted-foreground">成本价 {units(performance.dilutedPrice)}</p></td><td className="px-3 py-3 text-right tabular-nums">{row.market_value == null ? <p className="text-xs text-amber-700 dark:text-amber-400">待更新价格</p> : <p>{amount(row.market_value, row.currency)}</p>}<p className="mt-1 text-xs text-muted-foreground">现价 {units(row.current_price)}</p>{row.price_date ? <p className="mt-0.5 text-[11px] text-muted-foreground">{row.price_date}</p> : null}</td><td className={`px-3 py-3 text-right tabular-nums ${gainColor(performance.gain)}`}><p>{performance.gain == null ? '—' : amount(performance.gain, row.currency)}</p><p className="mt-1 text-xs">{performance.percent == null ? '—' : `${performance.percent}%`}</p></td><td className="px-3 py-3 text-right tabular-nums">{amount(row.dividends, row.currency)}</td><td className="px-3 py-3 text-right">{goal(row)}</td><td className="pr-2 text-right">{menu(row)}</td></tr> })}</tbody></table></div>
    <div className="xl:hidden">
      <MobileRecordToolbar count={rows.length} allExpanded={expansion.allExpanded} onToggle={expansion.toggleAll} />
      <div className="divide-y overflow-hidden rounded-xl border bg-card">{rows.map(row => {
        const expanded = expansion.isExpanded(row.id), panelId = expansion.panelId(row.id), performance = positionPerformance(row)
        return <article key={row.id} className="p-3">
          <div className="mb-3 flex items-start gap-2"><div className="min-w-0 flex-1"><h3 className="break-words text-sm font-semibold">{row.name}</h3><p className="mt-1 break-words text-xs leading-5 text-muted-foreground">{row.code ? `${row.code} · ` : ''}{row.account_name} · {kindName(row.kind)} · {row.currency}</p></div>{menu(row, true)}</div>
          <MobileRecordFields fields={[
            { label: '持有数量', value: units(row.quantity) },
            { label: '摊薄成本', value: amount(performance.dilutedCost, row.currency) },
            { label: '持仓市值', value: row.market_value == null ? '待更新价格' : amount(row.market_value, row.currency) },
            { label: '累计盈亏', value: <>{performance.gain == null ? '待更新价格' : amount(performance.gain, row.currency)}{performance.percent != null ? <span className="ml-1 text-xs">({performance.percent}%)</span> : null}</>, className: gainColor(performance.gain) },
            { label: '累计分红', value: amount(row.dividends, row.currency) },
            { label: '参考现价', value: units(row.current_price) },
            { label: '价格日期', value: row.price_date || '未录入' },
          ]} />
          {row.review_required ? <p className="mt-2 text-xs text-destructive">关联账户需核对，历史台账保留。</p> : null}
          <MobileRecordToggle expanded={expanded} panelId={panelId} onToggle={() => expansion.toggle(row.id)} />
          <div id={panelId} hidden={!expanded}>{expanded ? <div className="space-y-4 border-t pt-3">
            <MobileRecordFields fields={[
              { label: '摊薄成本价', value: units(performance.dilutedPrice) },
              { label: '剩余持仓成本', value: amount(row.holding_cost, row.currency) },
              { label: '移动平均成本价', value: units(row.average_cost) },
              { label: '累计卖出盈亏', value: amount(row.realized_gain, row.currency), className: gainColor(row.realized_gain) },
              { label: '剩余持仓浮动盈亏', value: amount(row.unrealized_gain, row.currency), className: gainColor(row.unrealized_gain) },
              { label: '独立费用', value: amount(row.extra_fees, row.currency) },
              { label: '累计买入金额', value: amount(row.buy_outflow, row.currency) },
              { label: '累计买入数量', value: units(row.buy_quantity) },
              { label: '已登记交易', value: `${row.trade_count} 笔` },
            ]} />
            <div><p className="mb-2 text-xs text-muted-foreground">标签</p><SeanLabelBadge name={row.label} /></div>
            <InvestmentGoals row={row} busy={busy} onEdit={() => onGoals(row)} />
            <Button type="button" size="sm" variant="outline" onClick={() => onDetails(row)}>查看交易明细</Button>
          </div> : null}</div>
        </article>
      })}</div>
    </div>
    <Dialog open={!!detail} onOpenChange={open => { if (!open) setSelected(null) }}><DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>{detail?.name} {detail?.code}</DialogTitle><DialogDescription>{detail?.account_name} · {detail ? kindName(detail.kind) : ''} · {detail?.currency}</DialogDescription></DialogHeader>{detail ? <div className="space-y-5 text-sm"><SeanLabelBadge name={detail.label} /><dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">{[['持有数量', units(detail.quantity)], ['摊薄成本', amount(detailPerformance?.dilutedCost, detail.currency)], ['摊薄成本价', units(detailPerformance?.dilutedPrice)], ['累计盈亏', amount(detail.total_gain, detail.currency)], ['盈亏比例', detailPerformance?.percent == null ? '—' : `${detailPerformance.percent}%`], ['剩余持仓成本', amount(detail.holding_cost, detail.currency)], ['移动平均成本价', units(detail.average_cost)], ['参考现价', units(detail.current_price)], ['持仓市值', amount(detail.market_value, detail.currency)], ['剩余持仓浮动盈亏', amount(detail.unrealized_gain, detail.currency)], ['累计分红', amount(detail.dividends, detail.currency)], ['累计卖出盈亏', amount(detail.realized_gain, detail.currency)], ['价格日期', detail.price_date || '未录入']].map(([name, value]) => <div key={name}><dt className="text-xs text-muted-foreground">{name}</dt><dd className="mt-1 break-words font-medium tabular-nums">{value}</dd></div>)}</dl>{detail.goal_progress?.amount || detail.goal_progress?.quantity ? <InvestmentGoals row={detail} busy={busy} onEdit={() => act(onGoals, detail)} /> : null}{detail.review_required ? <p className="text-destructive">关联账户需要核对，历史台账保留。</p> : null}<div className="flex flex-wrap gap-2 border-t pt-4"><Button size="sm" variant="outline" disabled={busy || detail.review_required} onClick={() => act(onEdit, detail)}>更新现价／资料</Button><Button size="sm" disabled={busy || detail.review_required} onClick={() => act(onTrade, detail)}>登记交易</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => act(onDetails, detail)}>交易明细</Button>{!detail.goal_progress?.amount && !detail.goal_progress?.quantity ? <Button size="sm" variant="ghost" disabled={busy || detail.review_required} onClick={() => act(onGoals, detail)}>设置持仓目标</Button> : null}</div></div> : null}</DialogContent></Dialog>
  </>
}
