import type { BalanceSheet } from '@beecount/api-client'
import { AccountBrand } from '../../components/AccountBrand'
import { TypeIcon } from '../AccountTypeIcon'
import { financeMoney } from '../sean_finance/format'
import { gainColor } from '../sean_investment/format'

const groups = { liquid: '流动资产', term: '定期资产', investment: '投资资产', other: '其他资产', debt: '负债' }
type Group = keyof typeof groups
type Account = BalanceSheet['accounts'][number]

export function sheetParts(row: BalanceSheet) {
  const parts: { account: Account; group: Group; amount: number; split: boolean }[] = []
  for (const account of row.accounts) {
    const { account_type: kind, balance, principal } = account
    const debt = (kind === 'loan' || kind === 'credit_card') && balance <= 0
    const split = !!principal && principal > 0 && principal <= balance && kind !== 'deposit'
    const group = debt ? 'debt' : kind === 'deposit' ? 'term' : kind === 'investment' ? 'investment'
      : principal || ['cash', 'bank_card', 'alipay', 'wechat'].includes(kind ?? '') ? 'liquid' : 'other'
    if (split) parts.push({ account, group: 'term', amount: principal, split })
    parts.push({ account, group, amount: split ? +(balance - principal).toFixed(8) : balance, split })
  }
  return parts
}

export function SheetAccounts({ row, before }: { row: BalanceSheet; before?: BalanceSheet }) {
  const parts = sheetParts(row)
  const old = new Map(before?.accounts.map(a => [a.id, a]))
  return <section className="min-w-0 space-y-3">
    <h3 className="font-semibold">账户明细 <span className="text-xs font-normal text-muted-foreground">原币余额 · 小计按本位币</span></h3>
    {(Object.keys(groups) as Group[]).map(group => {
      const entries = parts.filter(p => p.group === group)
      if (!entries.length) return null
      const total = row.values?.[group]
      return <section key={group} className="overflow-hidden rounded-xl border">
        <h4 className="flex flex-wrap justify-between gap-1 bg-muted/60 px-3 py-2 text-xs font-medium">
          {groups[group]}<span className="break-all tabular-nums">{total == null ? '待核对' : financeMoney(total, row.currency)}</span>
        </h4>
        <div className="divide-y">{entries.map(({ account: a, amount, split }) => {
          const prev = old.get(a.id)
          const delta = prev?.currency === a.currency ? +(a.balance - prev.balance).toFixed(2) : null
          const term = split && group === 'term'
          const tail = a.card_last_four?.match(/\d{4}$/)?.[0]
          return <div key={a.id} className="flex items-center gap-2 px-3 py-3 sm:gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border bg-white">
              <AccountBrand account={a} size={24}><TypeIcon type={a.account_type || 'other'} size={22} /></AccountBrand>
            </span>
            <div className="min-w-0 flex-1 break-all">
              <div className="font-medium">{a.name}{tail && !a.name.includes(tail) && ' · ' + tail}</div>
              <div className="text-xs text-muted-foreground">{term ? '定期本金 · ' : split ? '扣除定期 · ' : ''}{a.currency}
                {!a.rate ? ' · 缺少汇率' : a.currency !== row.currency && ' · 汇率 ' + a.rate}</div>
            </div>
            <div className="max-w-[48%] break-all text-right tabular-nums">
              <div className="font-semibold">{financeMoney(amount, a.currency)}</div>
              {split && !term && <div className="text-xs text-muted-foreground">账户余额 {financeMoney(a.balance, a.currency)}</div>}
              {!term && delta != null && <div className={'text-xs ' + gainColor(delta)}>{split ? '整户环比 ' : '环比 '}
                {delta === 0 ? '持平' : (delta > 0 ? '+' : '') + financeMoney(delta, a.currency)}</div>}
            </div>
          </div>
        })}</div>
      </section>
    })}
  </section>
}
