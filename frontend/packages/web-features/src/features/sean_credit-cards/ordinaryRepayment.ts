import type { WorkspaceTransaction as Tx } from '@beecount/api-client'
import type { CreditCardStatement } from '../../lib/creditCardStatement'

// Deduplicate before replaying the balance as well as before applying payments.
export function uniqueCardRows(rows: Tx[]) {
  const latest = new Map<string, Tx>()
  for (const row of rows) {
    if (!row.id) continue
    const key = JSON.stringify([row.ledger_id, row.id])
    const prev = latest.get(key)
    if (!prev || (row.last_change_id ?? 0) >= (prev.last_change_id ?? 0)) latest.set(key, row)
  }
  return [...latest.values(), ...rows.filter(row => !row.id)]
}

export function ordinaryRepayment(statement: CreditCardStatement, rows: Tx[], now: Date) {
  const id = statement.accountSyncId
  const billed = Math.round(statement.statementDue * 100)
  let paid = 0
  for (const tx of rows) {
    if (tx.tx_type !== 'transfer' || tx.to_account_id !== id ||
        (tx.from_account_id ?? tx.account_id) === id || !(tx.amount > 0)) continue
    const at = Date.parse(tx.happened_at)
    // Transfers before this boundary are already reflected in statementDue.
    if (at >= +statement.cycle.endExclusive && at <= +now) paid += Math.round(tx.amount * 100)
  }
  return { paid: Math.min(billed, paid) / 100, due: Math.max(0, billed - paid) / 100 }
}
