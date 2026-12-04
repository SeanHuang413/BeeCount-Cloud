import type { InvestmentAccount } from '@beecount/api-client'
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@beecount/ui'
import { amount, gainColor } from './format'

export function InvestmentAccountCards({ accounts, busy, onCash }: { accounts: InvestmentAccount[]; busy: boolean; onCash: (row: InvestmentAccount) => void }) {
  return <div className="grid gap-4 xl:grid-cols-2">{accounts.map(row => <Card key={row.id}><CardHeader><CardTitle>{row.name} · {row.currency}</CardTitle><CardDescription>原账户登记总额 {amount(row.recorded_total, row.currency)} · 本页展示该账户全部已登记投资</CardDescription></CardHeader><CardContent className="space-y-3 text-sm">
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><div><p className="text-xs text-muted-foreground">可用现金</p><p className={row.cash != null && row.cash < 0 ? 'text-destructive' : ''}>{amount(row.cash, row.currency)}</p></div><div><p className="text-xs text-muted-foreground">已登记持仓市值</p><p>{amount(row.market_value, row.currency)}</p></div><div><p className="text-xs text-muted-foreground">台账估算总额</p><p>{amount(row.calculated_total, row.currency)}</p></div><div><p className="text-xs text-muted-foreground">剩余持仓成本</p><p>{amount(row.holding_cost, row.currency)}</p></div><div><p className="text-xs text-muted-foreground">持仓浮动盈亏</p><p className={gainColor(row.unrealized_gain)}>{amount(row.unrealized_gain, row.currency)}</p></div><div><p className="text-xs text-muted-foreground">已实现盈亏</p><p className={gainColor(row.realized_gain)}>{amount(row.realized_gain, row.currency)}</p></div><div><p className="text-xs text-muted-foreground">净分红</p><p>{amount(row.dividends, row.currency)}</p></div><div><p className="text-xs text-muted-foreground">独立费用</p><p>{amount(row.extra_fees, row.currency)}</p></div><div><p className="text-xs text-muted-foreground">累计总盈亏</p><p className={gainColor(row.total_gain)}>{amount(row.total_gain, row.currency)}</p></div></div>
    <p className="text-xs text-muted-foreground">累计买入支出 {amount(row.buy_outflow, row.currency)} · 同币种已记录转入 {amount(row.transfer_in, row.currency)} / 转出 {amount(row.transfer_out, row.currency)}</p>
    <p className="text-xs">与原账户差额：{amount(row.difference, row.currency)}</p>
    {row.cash_basis_at ? <p className="text-xs text-muted-foreground">现金基准 {amount(row.cash_basis, row.currency)} · {new Date(row.cash_basis_at).toLocaleString()}</p> : <p className="text-xs text-amber-700 dark:text-amber-400">现金待核对</p>}
    {row.missing_prices ? <p className="text-xs text-amber-700 dark:text-amber-400">{row.missing_prices} 个持仓待更新现价</p> : null}
    {row.review_required ? <p className="text-xs text-destructive">原账户已删除、改变类型或币种，请核对；历史台账保留。</p> : null}
    {row.ignored_transfers ? <p className="text-xs text-amber-700 dark:text-amber-400">{row.ignored_transfers} 笔未来或币种不一致的转账未纳入。{row.cash_review_required ? '现金基准之后存在币种不一致的转账，现金待核对。' : ''}</p> : null}
    <Button size="sm" variant="outline" disabled={busy || row.review_required} onClick={() => onCash(row)}>核对现金</Button>
  </CardContent></Card>)}</div>
}
