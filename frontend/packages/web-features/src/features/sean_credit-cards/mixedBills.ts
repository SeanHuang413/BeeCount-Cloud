import type { WorkspaceAccount, WorkspaceTransaction as Tx } from '@beecount/api-client'
import { clampCreditCalendarDay, resolveLatestCreditBillingCycle } from '../../lib/creditCardStatement'

// A payment due early in the month belongs to the previous month's statement.
// Pick the nominal month before clamping short months, so each bill occurs once.
export function billWindow(account: WorkspaceAccount, dueMonth: string) {
  const {billing_day: billingDay, payment_due_day: dueDay} = account
  if (!billingDay || !dueDay) return null
  const [year,month] = dueMonth.split('-').map(Number)
  const now = clampCreditCalendarDay(year,month-Number(billingDay>dueDay),billingDay)
  return resolveLatestCreditBillingCycle({billingDay,rule:account.billing_day_rule,now})
}

function key(date:Date, offset:number) {
  const d=new Date(date.getFullYear(),date.getMonth()+offset,1)
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')
}

export function ordinaryBills(account:WorkspaceAccount, rows:Tx[], now:Date, cutoff:number) {
  const totals=new Map<string,number>()
  const invalid=new Set<string>()
  const unique=new Map<string,Tx>()
  const currency=account.currency?.trim().toUpperCase()
  for (const tx of rows) {
    const id=JSON.stringify([tx.ledger_id,tx.id])
    const prior=unique.get(id)
    if (!prior || prior.last_change_id<tx.last_change_id) unique.set(id,tx)
  }
  for (const tx of unique.values()) {
    // Inbound transfers are repayments only, never a discount on a second statement.
    if (tx.tx_type==='transfer') {
      if (tx.to_account_id===account.id || (tx.from_account_id??tx.account_id)!==account.id) continue
    } else if (tx.account_id!==account.id) continue
    const date=new Date(tx.happened_at)
    if (!Number.isFinite(+date) || date>now || !account.billing_day || !account.payment_due_day) continue
    const cutoffDay=clampCreditCalendarDay(date.getFullYear(),date.getMonth()+1,account.billing_day).getDate()
    const next=date.getDate()>cutoffDay || (date.getDate()===cutoffDay && account.billing_day_rule!=='current_cycle')
    const month=key(date,Number(next)+Number(account.billing_day>account.payment_due_day))
    const cents=Math.round(tx.amount*100)
    if (!tx.id || !Number.isSafeInteger(cents) || cents<0 ||
        (tx.currency_code && tx.currency_code.toUpperCase()!==currency)) {
      invalid.add(month)
      continue
    }
    totals.set(month,(totals.get(month)??0)+(tx.tx_type==='income'?-cents:cents))
  }
  return (month:string)=>{
    const window=billWindow(account,month)
    if (!window) return {reason:'请设置账单日和还款日',amount:null}
    if (!Number.isFinite(cutoff) || cutoff>+window.start || invalid.has(month))
      return {reason:'账期流水不完整或币种不符',amount:null}
    if (window.statementDate>now) return {reason:'未出账',amount:null}
    return {reason:'',amount:totals.get(month)??0}
  }
}
