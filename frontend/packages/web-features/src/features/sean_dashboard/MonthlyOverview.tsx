import { RecordIcon } from '../sean_shared/RecordIcon'
import { Card } from '@beecount/ui'
import { financeMoney } from '../sean_finance/format'
import type { DashboardExtras } from './Panel'

type Amount = { currency: string; amount: number }
export type MonthlyData = {
  cards?: Amount[]
  terms?: Amount[]
  budgets?: { name: string; total: boolean; limit: number; used?: number | null }[]
}

function totals(rows?: Amount[]) {
  if (!rows) return '—'
  const amounts = new Map<string, number>()
  for (const row of rows) amounts.set(row.currency, (amounts.get(row.currency) ?? 0) + Math.round(row.amount * 100))
  return Array.from(amounts, ([code, cents]) => financeMoney(cents / 100, code)).join(' · ') || '暂无记录'
}

export function remaining(limit: number, used?: number | null) {
  return used == null ? null : (Math.round(limit * 100) - Math.round(used * 100)) / 100
}

type Props = { data: DashboardExtras; currency: string; hidden: string[]; masked: boolean }

export function MonthlySummary({ data, currency, hidden, masked, current }: Props & { current: boolean }) {
  const budgets = data.budgets?.filter(row => row.total)
  const total = budgets?.length === 1 ? budgets[0] : undefined
  const left = total && remaining(total.limit, total.used)
  const items = [
    current ? ['信用卡', '本月信用卡与贷款待还', totals(data.cards), '信用卡按已出账金额，贷款按本月计划，扣除已匹配还款后汇总']
      : ['信用卡', '当月到期账单', totals(data.cards), '按现有账单及贷款计划推算，未扣还款'],
    ['定期存款', current ? '本月定期到期' : '当月定期到期', totals(data.terms), current ? '仍在持有的到期本金' : '含到期续存，排除提前支取'],
    ['预算', '本月预算剩余', left == null ? '—' : financeMoney(left, currency),
      budgets?.length === 0 ? '未设置自然月总预算' : '仅按总预算计算，负数表示超支'],
  ].filter(([key]) => !hidden.includes(key) && (current || key !== '预算'))
  if (!items.length) return null
  return <div className={current ? 'grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3' : 'grid grid-cols-2 gap-2 md:gap-3'}>
    {items.map(([key, title, value, hint]) => <Card key={key} className={'min-w-0 space-y-1 p-3 md:p-4 ' + (key === '预算' ? 'max-md:col-span-2 max-md:grid max-md:grid-cols-2 max-md:items-center max-md:space-y-0' : '')}>
      <h2 className="font-medium">{title}</h2>
      <strong className="block text-lg md:text-xl tabular-nums [overflow-wrap:anywhere]">{masked ? '••••' : data.pending.includes(key) ? '读取中…' : value}</strong>
      <p className="col-span-2 text-xs text-muted-foreground md:text-sm">{hint}</p>
    </Card>)}
  </div>
}

export function MonthlyBudgets({ data, currency, masked }: Props) {
  const money = (n?: number | null) => n == null ? '—' : financeMoney(n, currency)
  return <Card className="min-w-0 space-y-3 p-4 lg:col-span-2">
    <h2 className="font-semibold">本月预算执行</h2>
    {masked ? '••••' : !data.budgets?.length ? (data.budgets ? '暂无自然月预算' : '暂无可用数据') :
      <div className="grid gap-4 md:grid-cols-2">{data.budgets.map(({ name, limit, used }, i) => {
        const left = remaining(limit, used)
        const over = left != null && left < 0
        const rate = used != null && limit > 0 ? used / limit * 100 : null
        return <div key={i} className="min-w-0 space-y-2 rounded-lg border p-3 tabular-nums [overflow-wrap:anywhere]">
          <div className="flex flex-wrap justify-between gap-2 font-medium">
            <span><RecordIcon kind="plan" />{name}</span><span className={over ? 'text-red-600 dark:text-red-400' : ''}>
              {over && '超预算 · '}使用率 {rate == null ? '—' : rate.toFixed(2) + '%'}
            </span>
          </div>
          {rate != null && <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className={'h-full rounded-full ' + (over ? 'bg-red-500' : 'bg-primary')}
              style={{ width: Math.min(100, Math.max(0, rate)) + '%' }} />
          </div>}
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span>已用 {money(used)}</span><span>额度 {money(limit)}</span>
            <span className={over ? 'text-red-600 dark:text-red-400' : ''}>剩余 {money(left)}</span>
          </div>
        </div>
      })}</div>}
  </Card>
}
