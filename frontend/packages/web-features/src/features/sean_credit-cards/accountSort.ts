import type { ReadAccount, WorkspaceTransaction } from '@beecount/api-client'
import { accountBalance } from '../../lib/assetAggregation'
import { dueDate, monthKey, shift } from './plans'
import type { AnalyzedCard } from './analysis'

export type SortMode = 'smart' | 'activity' | 'recent' | 'balance' | 'debt' | 'due' | 'date'
type Rank = { count: number; last: number; due: number | null; days: number | null; arrears: boolean }
export type Ranks = Map<string, Rank>
const empty: Rank = { count: 0, last: 0, due: null, days: null, arrears: false }

function paymentDays(card: AnalyzedCard, today: Date) {
  const day = card.account.payment_due_day
  if (!day) return { days: null, arrears: false }
  // The standard calendar rolls forward after the due date. Sort by the billed cycle.
  let date = card.date
  const issued = card.statement?.cycle.statementDate
  if (!card.settings && issued) {
    date = dueDate(shift(monthKey(issued), day < (card.account.billing_day ?? issued.getDate()) ? 1 : 0), day)
  }
  let arrears = false
  if (card.plan) {
    for (const row of card.plan.pending) {
      if (row.unknown || row.unbilled || row.month >= card.plan.month) continue
      const unpaid = dueDate(row.month, day)
      if (unpaid && unpaid < today) {
        arrears = true
        if (!date || unpaid < date) date = unpaid
      }
    }
  }
  return { days: date ? Math.round((+date - +today) / 86400000) : null, arrears }
}

export function rankAccounts(rows: WorkspaceTransaction[], cards: AnalyzedCard[], now: Date): Ranks {
  const ranks: Ranks = new Map()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89)
  const credit = new Map(cards.map(card => [card.account.id, card]))
  for (const card of cards) {
    ranks.set(card.account.id, { ...empty, ...paymentDays(card, today), due: card.plan?.calendarMonth ? card.plan.calendarMonth.due : card.due })
  }
  const seen = new Set<string>()
  for (const tx of rows) {
    const time = Date.parse(tx.happened_at)
    if (!(time >= +start && time <= +now) || !(tx.amount > 0)) continue
    const key = JSON.stringify([tx.ledger_id, tx.id])
    if (seen.has(key)) continue
    seen.add(key)
    if (tx.tx_type !== 'transfer' && /退款|退費|退费|退貨|退货|refund/i.test(tx.category_name ?? '')) continue
    const ids = tx.tx_type === 'transfer' ? [tx.from_account_id ?? tx.account_id, tx.to_account_id] : [tx.account_id]
    for (const id of new Set(ids)) {
      if (!id) continue
      const card = credit.get(id)
      if (card && (tx.tx_type !== 'expense' || card.settings?.mode === 'loan')) continue
      const rank = ranks.get(id) ?? { ...empty }
      rank.count++
      rank.last = Math.max(rank.last, time)
      ranks.set(id, rank)
    }
  }
  return ranks
}

function priority(rank: Rank) {
  if (rank.days === null) return 2
  if (rank.arrears || (rank.days < 0 && (rank.due ?? 0) > 0)) return 0
  return rank.days >= 0 && rank.days <= 7 && (rank.due ?? 0) > 0 ? 1 : 2
}

export function compareAccounts(a: ReadAccount, b: ReadAccount, mode: SortMode, ranks: Ranks) {
  const x = ranks.get(a.id) ?? empty
  const y = ranks.get(b.id) ?? empty
  if (mode === 'smart') {
    const diff = priority(x) - priority(y)
    if (diff) return diff
  }
  if (mode === 'balance' || mode === 'debt' || mode === 'due') {
    const currency = (a.currency ?? '').localeCompare(b.currency ?? '')
    if (currency) return currency
    if (mode === 'balance') return accountBalance(b) - accountBalance(a)
    if (mode === 'debt') return Math.min(0, accountBalance(a)) - Math.min(0, accountBalance(b))
    return (y.due ?? -1) - (x.due ?? -1)
  }
  if (mode === 'date') return (x.days ?? Infinity) - (y.days ?? Infinity) || 0
  if (mode === 'recent') return y.last - x.last
  return y.count - x.count || y.last - x.last
}
