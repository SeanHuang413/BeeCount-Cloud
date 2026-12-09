import { CalendarDays } from 'lucide-react'
import type { CloudNotification } from '@beecount/api-client'
import type { useT } from '@beecount/ui'
import { routePath } from '../state/router'

export function termMaturityPresentation(item: CloudNotification<'term_deposit_maturity'>, t: ReturnType<typeof useT>) {
  return {
    icon: CalendarDays,
    title: t(item.days_remaining <= 0 ? 'notifications.term.due' : 'notifications.term.upcoming'),
    summary: `${item.title} · ${item.bank_name}`,
    details: <div className="mt-2 space-y-1 break-words text-xs text-muted-foreground">
      <p>{t('notifications.term.maturity', { date: item.maturity_date })} · {item.days_remaining <= 0
        ? t('notifications.term.pending') : t('notifications.term.remaining', { days: item.days_remaining })}</p>
      <p>{t('notifications.term.principal', { amount: new Intl.NumberFormat(undefined, { style: 'currency', currency: item.currency }).format(item.principal) })}</p>
      <p>{t('notifications.term.timezone', { timezone: item.timezone })}</p>
    </div>,
    action: { label: t('notifications.term.open'), to: routePath({ kind: 'app', ledgerId: '', section: 'sean-term-deposits' }) },
  }
}
