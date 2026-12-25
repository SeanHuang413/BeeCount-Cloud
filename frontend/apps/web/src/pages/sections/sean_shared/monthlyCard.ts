import type { readReportTransactions } from './readReportData'
import type { createReportCache } from './SeanReportCache'
import type { WorkspaceAccount } from '@beecount/api-client'
import { clampCreditCalendarDay, computeCreditCardStatementFromBalanceAndRecentRows,
  ordinaryRepayment, uniqueCardRows, normalizeBillingDayRule, resolveLatestCreditBillingCycle } from '@beecount/web-features'
import { fetchAccountTransactionsSince } from '../../../lib/creditStatementLoader'

export async function monthlyCard(token: string, card: WorkspaceAccount, now: Date, historical = false, cache?: ReturnType<typeof createReportCache> | null) {
  const { billing_day: billingDay, payment_due_day: paymentDueDay } = card
  if (!billingDay || !paymentDueDay || billingDay > 31 || paymentDueDay > 31 ||
      billingDay < 1 || paymentDueDay < 1 || card.balance == null) return null
  const due = clampCreditCalendarDay(now.getFullYear(), now.getMonth() + 1, paymentDueDay)
  // Anchor the cycle at this month's payment date even after the next bill has been issued.
  const cycle = resolveLatestCreditBillingCycle({ billingDay, paymentDueDay,
    rule: normalizeBillingDayRule(card.billing_day_rule), now: due })
  if (cycle.statementDate > now) return { due, amount: null }
  const from = cycle.start.toISOString()
  const stamp = new Date()
  // Only the all-ledger, all-type scan can replace an account query.
  const complete = cache?.completed(stamp, 'card-activity').find(entry => {
    const result = entry.value as Awaited<ReturnType<typeof readReportTransactions>>
    return entry.parts[1] === token && Number(entry.parts[2]) <= +cycle.start &&
      result && !result.truncated && result.total === result.transactions.length
  })?.value as Awaited<ReturnType<typeof readReportTransactions>> | undefined
  const load = () => fetchAccountTransactionsSince(token, card.id, from)
  const { items: raw, truncated } = complete ? {
    items: complete.transactions.filter(t => Date.parse(t.happened_at) >= +cycle.start &&
      (t.account_id === card.id || t.from_account_id === card.id || t.to_account_id === card.id)),
    truncated: false,
  } : await (cache?.read(['monthly-card', token, card.id, from], stamp, load, undefined, 60_000).promise ?? load())
  const items = uniqueCardRows(raw)
  if (truncated || items.some(t => t.currency_code && card.currency && t.currency_code.toUpperCase() !== card.currency.toUpperCase())) return null
  const statement = computeCreditCardStatementFromBalanceAndRecentRows({
    accountSyncId: card.id, currentBalance: card.balance, initialBalance: card.initial_balance ?? 0,
    accountTxCount: card.tx_count, billingDay, paymentDueDay, rule: card.billing_day_rule,
    transactionsSinceCycleStart: items, now: due, truncated,
  })
  if (!statement) return null
  if (historical) return { due, amount: statement.statementDue }
  return { due, amount: ordinaryRepayment(statement, items, now).due }
}
