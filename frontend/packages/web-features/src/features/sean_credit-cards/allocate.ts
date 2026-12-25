import type { WorkspaceTransaction as Tx } from '@beecount/api-client'

export type PaymentPart = { tx: Tx; cents: number }
export type PaymentRow = {
  amount: number; manual: boolean; paid: number; unknown: boolean
  parts: PaymentPart[]; inferred: boolean; corrected: boolean
  partialBill: boolean; unbilled: boolean; byBill: boolean
}
type Cycle = {
  records: Tx[]; credit: number; ordinary: number; unknown: boolean
  correction?: number; rows: PaymentRow[]
}

// Every transaction has one spendable balance within its due-date interval.
export function allocate(c: Cycle, elapsed: boolean) {
  const open = c.rows.filter(row=>!row.manual)
  if (c.unknown) {
    for (const row of open) row.unknown = elapsed
    return
  }
  const pool = c.correction === undefined
    ? c.records.map(tx=>({tx,cents:Math.round(tx.amount*100)}))
      .sort((a,b)=>Date.parse(a.tx.happened_at)-Date.parse(b.tx.happened_at) || a.tx.id.localeCompare(b.tx.id))
    : [{tx:null,cents:c.credit}]

  function take(amount:number, row?:PaymentRow, exact?:typeof pool[number]) {
    for (const part of exact ? [exact] : pool) {
      if (!amount) break
      const cents = Math.min(amount,part.cents)
      if (!cents) continue
      part.cents -= cents
      amount -= cents
      if (row && !row.manual) {
        row.paid += cents
        if (part.tx) row.parts.push({tx:part.tx,cents})
        else row.corrected = true
      }
    }
  }

  // A manually closed period already accounts for the corresponding payment.
  const manual = c.rows.filter(row=>row.manual)
  let reserve = 0
  for (const row of manual) {
    const match = pool.find(part=>part.cents===row.amount)
    if (match) take(row.amount,undefined,match)
    else reserve += row.amount
  }
  take(reserve)
  // Only whole, unspent transfers can be exact matches. Equal installments remain ambiguous.
  for (const row of open) {
    if (open.filter(r=>r.amount===row.amount).length!==1) continue
    const match = pool.find(part=>part.tx && part.cents===row.amount && Math.round(part.tx.amount*100)===part.cents)
    if (match) take(row.amount,row,match)
  }
  take(c.ordinary)
  const rest = open.filter(row=>row.paid===0)
  const available = pool.reduce((n,p)=>n+p.cents,0)
  const outstanding = rest.reduce((n,r)=>n+r.amount,0)
  // Combined full payment, then a unique cumulative match, then stable plan order.
  if (available>0 && available<outstanding) {
    const matches = rest.filter(row=>row.amount===available)
    if (matches.length===1) {
      take(available,matches[0])
      matches[0].inferred = !matches[0].corrected
      return
    }
  }
  for (const row of rest) {
    take(row.amount,row)
    row.inferred = row.paid>0 && !row.corrected && rest.length>1
  }
}
