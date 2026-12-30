import { createContext, useContext } from 'react'
import type { ReadAccount } from '@beecount/api-client'
import { useLocale, useT } from '@beecount/ui'
import { Amount } from '../../components/Amount'
import type { CreditCardStatement } from '../../lib/creditCardStatement'
import { dueDate as dateInMonth, monthKey, shift } from '../sean_credit-cards/plans'

type Payment = { due: number | null; paid: number | null }
type Plan = Payment & {
  loan: boolean
  date?: Date | null
  day?: number | null
  progress: { name: string; paid: number | null; terms: number }[]
}

export const AccountPayments = createContext<{
  payments?: Map<string, Payment>
  plans?: Map<string, Plan>
  pending?: boolean
  failed?: boolean
}>({})

const words = {
  'zh-CN': { paid: '已还', due: '剩余待还', missing: '待核对', noPlan: '未设还款计划', late: '已过还款日', day: '日' },
  'zh-TW': { paid: '已還', due: '剩餘待還', missing: '待核對', noPlan: '未設還款計畫', late: '已過還款日', day: '日' },
  en: { paid: 'Paid', due: 'Remaining', missing: 'Unverified', noPlan: 'No repayment plan', late: 'Past due', day: '' },
  it: { paid: 'Pagato', due: 'Residuo', missing: 'Da verificare', noPlan: 'Nessun piano', late: 'Scaduto', day: '' },
}

export function PaymentDetails({ row, statement }: { row: ReadAccount; statement?: CreditCardStatement }) {
  const t = useT()
  const { locale } = useLocale()
  const text = words[locale]
  const { plans, payments, pending, failed } = useContext(AccountPayments)
  const plan = plans?.get(row.id)
  const loan = plan?.loan || row.account_type === 'loan'
  const payment = plan ?? (!loan && plans ? payments?.get(row.id) : undefined)
  const day = row.payment_due_day || plan?.day
  // Match the statement month before clamping short months. The next calendar
  // due date can already belong to another statement after the deadline.
  const offset = row.billing_day && day && row.billing_day > day ? 1 : 0
  const dueDate = plan ? plan.date : loan || !statement ? null :
    dateInMonth(shift(monthKey(statement.cycle.statementDate), offset), day)
  const billing = plan && dueDate ? dateInMonth(shift(monthKey(dueDate), -offset), row.billing_day)
    : statement?.cycle.statementDate
  const format = (date: Date) => date.toLocaleDateString(locale, { month: 'short', day: 'numeric' })
  const now = new Date()
  const days = dueDate && Math.round((+dueDate - +new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000)
  const money = (value: number) => <Amount value={value} compact={false} showCurrency
    currency={row.currency || 'CNY'} size="md" bold />
  const complete = payment?.due != null && payment.paid != null
  return <div className="mb-3 mr-2 flex w-full min-w-0 flex-wrap items-center gap-x-6 gap-y-1 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground [overflow-wrap:anywhere] sm:ml-[60px] sm:mr-14 sm:text-sm">
    <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {(!loan || !!row.billing_day) && <span>{row.billing_day
        ? <>{t('detail.account.billingDay')} {billing && !loan ? format(billing) : row.billing_day + text.day}</>
        : t('accounts.credit.statement.cardMissingBillingDay')}</span>}
      <span>{day ? t('accounts.credit.statement.dueDateShort', { date: dueDate ? format(dueDate) : day + text.day })
        : t('accounts.credit.statement.cardMissingPaymentDueDay')}</span>
      {days != null && payment?.due != null && payment.due > 0 &&
        <span className={days <= 3 ? 'font-medium text-destructive' : ''}>
          {days < 0 ? text.late : days === 0 ? t('accounts.credit.statement.dueToday') :
            t('accounts.credit.statement.daysLeft', { days })}
        </span>}
    </span>
    {payment?.due != null && <span className="font-medium text-foreground">{text.due} {money(payment.due)}</span>}
    {!complete && <span>{pending ? t('common.loading') : !failed && plans && loan && !plan ? text.noPlan : text.missing}</span>}
    {(complete || !!plan?.progress.length) && <details className="group ml-auto open:ml-0 open:w-full">
      <summary className="cursor-pointer py-1 text-foreground">
        <span className="group-open:hidden">{t('accounts.credit.statement.expandBreakdown')}</span>
        <span className="hidden group-open:inline">{t('accounts.credit.statement.collapseBreakdown')}</span>
      </summary>
      <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2 border-t pt-2">
        {payment?.due != null && payment.paid != null && <>
          <span>{t('accounts.credit.statement.dueTitle')} {money(payment.due + payment.paid)}</span>
          <span>{text.paid} {money(payment.paid)}</span>
        </>}
        {plan?.progress.map((p, i) => <span key={i}>{p.name} · {text.paid} {p.paid ?? '—'}/{p.terms}</span>)}
      </div>
    </details>}
  </div>
}
