import { billWindow, type ordinaryBills } from './mixedBills'
import type { WorkspaceAccount } from '@beecount/api-client'
import type { WorkspaceTransaction as Tx } from '@beecount/api-client'

export type TransferHistory = {
  bill?: ReturnType<typeof ordinaryBills>
  byMonth: Map<string, Tx[]>
  uncertain: Set<string>
  cutoff: number
}

export function transferHistory(
  transactions: Tx[], account: string, currency: string, day: number | null | undefined,
  now: Date, cutoff: number, mixed?: { account: WorkspaceAccount; firstMonth: string },
): TransferHistory {
  const byMonth = new Map<string,Tx[]>()
  const uncertain = new Set<string>()
  const unique = new Map<string,Tx>()
  for (const tx of transactions) {
    if (tx.tx_type === 'income') {
      if (tx.account_id !== account || tx.amount <= 0) continue
    } else if (tx.tx_type !== 'transfer' || tx.to_account_id !== account ||
        (tx.from_account_id ?? tx.account_id) === account) continue
    const key = JSON.stringify([tx.ledger_id,tx.id])
    const previous = unique.get(key)
    if (!previous || previous.last_change_id < tx.last_change_id) unique.set(key,tx)
  }
  for (const tx of unique.values()) {
    const d = new Date(tx.happened_at)
    if (!Number.isFinite(d.getTime()) || d > now) continue
    // One local calendar interval per repayment. The due day itself is inclusive.
    const end = new Date(d.getFullYear(), d.getMonth() + (day && d.getDate()>day ? 1 : 0), 1)
    const month = end.getFullYear() + '-' + String(end.getMonth()+1).padStart(2,'0')
    if (mixed && tx.tx_type === 'income') {
      // The initial scan also includes purchases and refunds before the first plan.
      if (month < mixed.firstMonth) continue
      const window = billWindow(mixed.account, month)
      if (!window || d < window.endExclusive) continue
    }
    if ((tx.currency_code && tx.currency_code.toUpperCase() !== currency) ||
        !Number.isSafeInteger(Math.round(tx.amount*100)) || tx.amount <= 0 || !tx.id) {
      uncertain.add(month)
      continue
    }
    const list = byMonth.get(month) ?? []
    list.push(tx)
    byMonth.set(month,list)
  }
  return {byMonth, uncertain, cutoff}
}
