import { AccountBrand } from '../../components/AccountBrand'
import type { InvestmentAccount } from '@beecount/api-client'
import { Button, Card, CardContent, CardHeader, CardTitle } from '@beecount/ui'
import { ReportHelp } from '../../lib/ReportHelp'
import { amount, gainColor } from './format'

function Metric({ label, value, color = '' }: { label: string; value: string; color?: string }) {
  return <div className="min-w-0 space-y-1"><p className="text-xs text-muted-foreground">{label}</p><p className={`break-words font-mono text-lg font-semibold tabular-nums ${color}`}>{value}</p></div>
}

export function InvestmentAccountCards({ accounts, busy, onCash }: { accounts: InvestmentAccount[]; busy: boolean; onCash?: (row: InvestmentAccount) => void }) {
  return <div className={accounts.length > 1 ? 'grid gap-4 xl:grid-cols-2' : 'grid gap-4'}>{accounts.map(row => <Card key={row.id}>
    <CardHeader className="space-y-3"><div className="flex items-center justify-between gap-2"><CardTitle className="text-base"><AccountBrand account={{ name: row.name, account_type: 'investment' }} size={20} />{row.name} <span className="text-xs font-normal text-muted-foreground">{row.currency}</span></CardTitle>
      <ReportHelp label="投资账户金额说明" text="账户总额读取原账本，可能同时包含现金和持仓，不自动当作可用现金。下方现金与市值按已登记投资计算；核对现金后可查看台账估算总额及差额。账户卡片始终展示完整账户，不受标签和投资类型筛选影响。" />
    </div><div><p className="text-xs text-muted-foreground">账户总额</p><p className="mt-1 break-words font-mono text-3xl font-bold tabular-nums">{amount(row.recorded_total, row.currency)}</p></div></CardHeader>
    <CardContent className="space-y-4 text-sm"><div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
      <Metric label="可用现金" value={amount(row.cash, row.currency)} color={row.cash != null && row.cash < 0 ? 'text-destructive' : ''} />
      <Metric label="持仓市值" value={amount(row.market_value, row.currency)} />
      <Metric label="累计盈亏" value={amount(row.total_gain, row.currency)} color={gainColor(row.total_gain)} />
    </div>
    {row.missing_prices ? <p className="text-xs text-amber-700 dark:text-amber-400">{row.missing_prices} 个持仓待更新现价</p> : null}
    {row.review_required ? <p className="text-xs text-destructive">原账户已删除、改变类型或币种，请核对。</p> : null}
    {row.ignored_transfers ? <p className="text-xs text-amber-700 dark:text-amber-400">{row.ignored_transfers} 笔未来或币种不一致的转账未纳入。{row.cash_review_required ? '现金待核对。' : ''}</p> : null}
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3"><details className="min-w-0 flex-1 text-xs"><summary className="w-fit cursor-pointer text-muted-foreground">更多数据</summary>
      <div className="mt-4 grid grid-cols-2 gap-4">
        <Metric label="台账估算总额" value={amount(row.calculated_total, row.currency)} />
        <Metric label="与账户差额" value={amount(row.difference, row.currency)} />
        <Metric label="持仓成本" value={amount(row.holding_cost, row.currency)} />
        <Metric label="浮动盈亏" value={amount(row.unrealized_gain, row.currency)} color={gainColor(row.unrealized_gain)} />
        <Metric label="累计卖出盈亏" value={amount(row.realized_gain, row.currency)} color={gainColor(row.realized_gain)} />
        <Metric label="净分红" value={amount(row.dividends, row.currency)} />
        <Metric label="独立费用" value={amount(row.extra_fees, row.currency)} />
        <Metric label="累计买入" value={amount(row.buy_outflow, row.currency)} />
        <Metric label="转入" value={amount(row.transfer_in, row.currency)} />
        <Metric label="转出" value={amount(row.transfer_out, row.currency)} />
      </div>{row.cash_basis_at ? <p className="mt-4 text-muted-foreground">现金基准 {amount(row.cash_basis, row.currency)} · {new Date(row.cash_basis_at).toLocaleString()}</p> : null}
    </details>{onCash ? <Button size="sm" variant="outline" className="self-start" disabled={busy || row.review_required} onClick={() => onCash(row)}>核对现金</Button> : null}</div>
    </CardContent>
  </Card>)}</div>
}
