import { linkInvestmentAccount, type InvestmentData } from '@beecount/api-client'
import { financeRequestId } from '../sean_finance/financeRequestId'

type Sources = Pick<InvestmentData, 'sources' | 'accounts'>

export function unlinkedAccounts(data: Sources) {
  const linked = new Set(data.accounts.map(account => account.account_id))
  return data.sources.filter(source => !linked.has(source.id))
}

// Share a pending write across page changes and overlapping refreshes.
const pending = new Map<string, Promise<void>>()

export function linkSoleAccount(token: string, data: Sources) {
  if (data.sources.length !== 1) return null
  const source = unlinkedAccounts(data)[0]
  if (!source) return null
  const key = JSON.stringify([token, source.id])
  const existing = pending.get(key)
  if (existing) return existing
  const task = linkInvestmentAccount(token, source.id, financeRequestId())
    .then(() => undefined)
    .finally(() => pending.delete(key))
  pending.set(key, task)
  return task
}
