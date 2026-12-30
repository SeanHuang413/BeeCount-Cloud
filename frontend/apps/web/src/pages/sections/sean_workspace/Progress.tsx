import { useT } from '@beecount/ui'
import { RotateCw } from 'lucide-react'
import { createPortal } from 'react-dom'
import './progress.css'
import type { Snapshot } from './store'

type Task = Snapshot<unknown> & { refresh: () => Promise<void> }
const labels = {
  transactions: 'nav.transactions', accounts: 'nav.accounts', categories: 'nav.categories',
  tags: 'nav.tags', history: 'home.netWorthTrend.title', rates: 'home.assetComp.loading',
  statements: 'accounts.credit.statement.loading',
  plans: 'detail.account.paymentDueDay',
} as const
type Kind = keyof typeof labels

export function TopLoading({ label, done = 0, total = 1 }: { label: string; done?: number; total?: number }) {
  if (typeof document === 'undefined') return null
  return createPortal(
    <div className="sean-workspace-progress pointer-events-none fixed inset-x-0 top-0 z-[1000] h-1 overflow-hidden bg-primary/15"
      role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total}
      aria-valuenow={total > 1 ? done : undefined}>
      <div className="h-full bg-primary transition-[width] motion-reduce:transition-none"
        style={{ width: (done / total) * 100 + '%' }} />
      <div className="absolute inset-y-0 right-0 overflow-hidden" style={{ left: (done / total) * 100 + '%' }}>
        <div className="sean-workspace-sweep h-full w-1/3 rounded-full bg-primary" />
      </div>
    </div>, document.body)
}

export function WorkspaceSkeleton({ page }: { page: Kind }) {
  const t = useT()
  return <>
    <TopLoading label={t(labels[page]) + ' · ' + t('common.loading')} />
    <SkeletonRows page={page} />
  </>
}

function SkeletonRows({ page }: { page: Kind }) {
  const grid = page === 'tags' || page === 'categories'
  return <div aria-hidden="true" className={'mt-3 grid gap-3 motion-safe:animate-pulse ' +
    (grid ? 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4' : 'grid-cols-1')}>
    {page === 'accounts' && <div className="h-32 rounded-xl bg-muted" />}
    {Array.from({ length: grid ? 8 : 5 }, (_, i) =>
      <div key={i} className="flex items-center gap-3 rounded-xl border bg-card p-4">
        <div className="size-9 shrink-0 rounded-full bg-muted" />
        <div className="flex-1 space-y-2"><div className="h-3 w-2/3 rounded bg-muted" />
          <div className="h-2 w-2/5 rounded bg-muted" /></div>
        {!grid && <div className="h-4 w-16 rounded bg-muted" />}
      </div>)}
  </div>
}

export function WorkspaceProgress({ page, tasks }: { page: Kind; tasks: Partial<Record<Kind, Task>> }) {
  const t = useT()
  const entries = Object.entries(tasks) as [Kind, Task][]
  const pending = entries.filter(([, task]) => task.pending)
  const failed = entries.filter(([, task]) => task.failed)
  const done = entries.length - pending.length - failed.length
  const cold = tasks[page]?.data === undefined
  if (!pending.length && !failed.length) return null
  return <>
    {pending.length > 0 && <TopLoading done={done} total={entries.length}
      label={pending.map(([key]) => t(labels[key])).join(' · ') + ' · ' + t(cold ? 'common.loading' : 'shell.refresh')} />}
    {failed.map(([key, task]) => <div role="alert" key={key} className="mb-3 flex items-center gap-3 text-sm text-destructive">
      <span>{t(labels[key])} · {t('notice.failed')}</span>
      <button className="inline-flex items-center gap-1 underline" onClick={() => void task.refresh()}>
        <RotateCw className="size-3" />{t('notifications.retry')}
      </button>
    </div>)}
    {cold && tasks[page]?.pending && <SkeletonRows page={page} />}
  </>
}
