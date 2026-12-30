import { Card } from '@beecount/ui'
import { CalendarDays, CreditCard, Landmark } from 'lucide-react'
import { financeMoney } from '../sean_finance/format'
import { DashboardHelp } from './Help'

export type Repayment = {
  id: string
  name: string
  day: string
  kind: '信用卡' | '贷款'
  currency: string
  amount: number | null
}

type Props = { rows: Repayment[]; today: string; masked: boolean; incomplete?: boolean }

export function RepaymentSummary({ rows, today, masked, incomplete }: Props) {
  const totals = new Map<string, { 信用卡: number; 贷款: number }>()
  for (const row of rows) {
    if (row.amount === null) continue
    const group = totals.get(row.currency) ?? { 信用卡: 0, 贷款: 0 }
    group[row.kind] += Math.round(row.amount * 100)
    totals.set(row.currency, group)
  }
  return <Card className="min-w-0 space-y-3 p-4 tabular-nums sm:p-5">
    <div className="flex items-center gap-2">
      <CalendarDays className="size-5 text-primary" />
      <h2 className="font-semibold">本月还款提醒</h2>
      <DashboardHelp title="本月还款提醒" text="按本月还款日排列，扣除已匹配的转入和收入。已结清的账户不显示。未出账或资料不完整的金额不计入合计。未来 7 天内到期的款项会突出显示，已过还款日的余额请核对银行记录。" />
    </div>
    {masked ? <p>••••</p> : <>
      {[...totals].map(([code, group]) => <div key={code} className="grid grid-cols-2 gap-2 rounded-xl bg-muted/50 p-3 sm:grid-cols-3">
        {([['待还合计', group.信用卡 + group.贷款], ['信用卡', group.信用卡], ['贷款', group.贷款]] as const)
          .map(([label, cents], index) => <div key={label} className={index ? '' : 'col-span-2 sm:col-span-1'}>
            <p className="text-xs text-muted-foreground">{label}{!index && ' · ' + code}</p>
            <strong className={'break-all ' + (!index ? 'text-lg text-expense' : '')}>{incomplete && !cents ? '—' : financeMoney(cents / 100, code)}</strong>
          </div>)}
      </div>)}
      {incomplete && <p className="text-xs text-muted-foreground">仅汇总已确认的待还金额，部分账单或计划待核对。</p>}
      {!rows.length && !incomplete && <p className="text-sm text-muted-foreground">本月暂无待还款项。</p>}
      <div className="divide-y">
        {rows.map(row => {
          // Both dates are local calendar labels in the same month.
          const days = Number(row.day.slice(-2)) - Number(today.slice(-2))
          const label = days < 0 ? '已过还款日 ' + -days + ' 天' : days === 0 ? '今天到期' : '还剩 ' + days + ' 天'
          const Icon = row.kind === '贷款' ? Landmark : CreditCard
          return <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <div className="min-w-0 flex-1 basis-36">
              <p className="flex items-center gap-2 font-medium"><Icon className="size-4 shrink-0" /><span className="break-all">{row.name}</span></p>
              <p className="mt-1 text-xs text-muted-foreground">{row.kind} · {row.day.slice(5)} · <span className={days <= 7 ? 'font-semibold text-expense' : ''}>{label}</span></p>
            </div>
            <strong className="break-all">{row.amount === null ? '尚未出账' : financeMoney(row.amount, row.currency)}</strong>
          </div>
        })}
      </div>
    </>}
  </Card>
}
