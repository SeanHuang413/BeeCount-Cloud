import { Card } from '@beecount/ui'
import { financeMoney as money } from '../sean_finance/format'
import type { summarizeTerms } from './calculations'

export function TermOverview({ totals }: { totals: ReturnType<typeof summarizeTerms> }) {
  if (!totals.length) return null
  return <div className="space-y-3">
    {totals.map(t => <Card key={t.currency} className="overflow-hidden shadow-sm">
      <dl className="grid grid-cols-2 sm:grid-cols-3">
        <div className="col-span-2 border-b bg-muted/30 p-4 sm:col-span-1 sm:border-b-0 sm:border-r sm:p-5">
          <dt className="flex flex-wrap items-center gap-2 text-sm font-medium">
            存续本金
            <span className="rounded-md border bg-background px-2 py-0.5 text-xs font-normal text-muted-foreground">
              {t.currency} · {t.count} 张
            </span>
          </dt>
          <dd className="mt-2 break-words text-2xl font-semibold tabular-nums">{money(t.principal, t.currency)}</dd>
        </div>
        <div className="min-w-0 border-r p-4 sm:p-5">
          <dt className="text-sm leading-6 text-muted-foreground">预计利息</dt>
          <dd className="mt-2 break-words text-lg font-semibold tabular-nums sm:text-2xl">
            {t.unconfirmed ? '待确认' : <span className="text-income">{money(t.interest, t.currency)}</span>}
          </dd>
        </div>
        <div className="min-w-0 p-4 sm:p-5">
          <dt className="text-sm leading-6 text-muted-foreground">预计本息</dt>
          <dd className="mt-2 break-words text-lg font-semibold tabular-nums sm:text-2xl">
            {t.unconfirmed ? '待确认' : money(t.principal + t.interest, t.currency)}
          </dd>
        </div>
      </dl>
      {(t.unconfirmed > 0 || t.review > 0) && <div className="space-y-1 border-t px-4 py-2 text-sm">
        {t.unconfirmed > 0 && <p className="text-amber-700 dark:text-amber-400">{t.unconfirmed} 张存单利息待银行确认，暂不汇总预计本息。</p>}
        {t.review > 0 && <p className="text-destructive">{t.review} 张存单需要核对。</p>}
      </div>}
    </Card>)}
  </div>
}
