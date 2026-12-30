import type { ContextType } from 'react'
import { readCardPlans, type CardSettings, type WorkspaceAccount, type WorkspaceTransaction } from '@beecount/api-client'
import { readRepayments } from '@beecount/web-features'
import type { ReportCache } from './SeanReportCache'
import { readReportAccounts, readReportTransactions } from './readReportData'

type Cache = ContextType<typeof ReportCache>
const lifetime = 60_000
export type CardSnapshot = {
  accounts: WorkspaceAccount[]
  rows: WorkspaceTransaction[]
  total: number
  now: Date
  from: Date
  plans: CardSettings[] | null
  repayments?: Awaited<ReturnType<typeof readRepayments>>
  statementError: boolean
  pending?: 'statements' | 'repayments'
}

export function readCardAccounts(token: string, cache: Cache, active: () => boolean) {
  return cache?.read(['accounts', token], new Date(), current => readReportAccounts(token, current), undefined, lifetime).promise
    ?? readReportAccounts(token, active)
}

export async function readCardSnapshot(token: string, cache: Cache, all: WorkspaceAccount[],
  active: () => boolean, preview?: (data: CardSnapshot) => void): Promise<CardSnapshot> {
  const accounts = all.filter(a => a.account_type === 'credit_card' || a.account_type === 'loan')
  const now = new Date()
  const from = accounts.length ? new Date(now.getFullYear(), now.getMonth() - 11, 1)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89)
  const base = { accounts, now, from, plans: null, rows: [], total: 0, statementError: false }
  if (active()) preview?.({ ...base, pending: 'statements' })

  function shared<T>(name: string, load: (current: () => boolean) => Promise<T>, scope?: unknown) {
    return cache?.read([name, token, +from, scope], now, load, undefined, lifetime).promise ?? load(active)
  }
  const settings = accounts.length ? shared('card-settings', () => readCardPlans(token)).catch(() => null) : Promise.resolve([])
  const statements = shared('card-activity', current =>
    readReportTransactions(token, undefined, { dateFrom: from.toISOString() }, current)).catch(() => null)
  const plans = await settings
  // Start the independent history scan as soon as settings arrive, even during pagination.
  const history = active() && plans?.length
    ? shared('card-repayments', current => readRepayments(token, { accounts, now }, plans, current),
        plans.map(p => [p.account, p.revision])).catch(() => undefined)
    : undefined
  const result = await statements
  const data = { ...base, plans, rows: result?.transactions ?? [], total: result?.total ?? 0, statementError: !result }
  if (history && active()) preview?.({ ...data, pending: 'repayments' })
  return { ...data, repayments: await history }
}
