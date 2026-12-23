import type { WorkspaceAccount } from '@beecount/api-client'
import { clampCreditCalendarDay, computeCreditCardStatementFromBalanceAndRecentRows,
  normalizeBillingDayRule, resolveLatestCreditBillingCycle } from '@beecount/web-features'
import { fetchAccountTransactionsSince } from '../../../lib/creditStatementLoader'

export async function monthlyCard(token: string, card: WorkspaceAccount, now: Date, historical = false) {
  const { billing_day: billingDay, payment_due_day: paymentDueDay } = card
  if (!billingDay || !paymentDueDay || billingDay > 31 || paymentDueDay > 31 ||
      billingDay < 1 || paymentDueDay < 1 || card.balance == null) return null
  const due = clampCreditCalendarDay(now.getFullYear(), now.getMonth() + 1, paymentDueDay)
  // Anchor the cycle at this month's payment date even after the next bill has been issued.
  const cycle = resolveLatestCreditBillingCycle({ billingDay, paymentDueDay,
    rule: normalizeBillingDayRule(card.billing_day_rule), now: due })
  if (cycle.statementDate > now) return { due, amount: null }
  const { items, truncated } = await fetchAccountTransactionsSince(token, card.id, cycle.start.toISOString())
  if (truncated || items.some(t => t.currency_code && card.currency && t.currency_code.toUpperCase() !== card.currency.toUpperCase())) return null
  const statement = computeCreditCardStatementFromBalanceAndRecentRows({
    accountSyncId: card.id, currentBalance: card.balance, initialBalance: card.initial_balance ?? 0,
    accountTxCount: card.tx_count, billingDay, paymentDueDay, rule: card.billing_day_rule,
    transactionsSinceCycleStart: items, now: due, truncated,
  })
  if (!statement) return null
  if (historical) return { due, amount: statement.statementDue }
  let cents = Math.round(statement.statementDue * 100)
  for (const tx of items) {
    const at = new Date(tx.happened_at)
    if (at >= cycle.endExclusive && at <= now && tx.tx_type === 'transfer' &&
        tx.to_account_id === card.id && (tx.from_account_id ?? tx.account_id) !== card.id)
      cents -= Math.round(tx.amount * 100)
  }
  return { due, amount: Math.max(0, cents) / 100 }
}
