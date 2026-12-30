import { billWindow } from './mixedBills'
import { fetchWorkspaceTransactions, type CardSettings, type WorkspaceAccount, type WorkspaceTransaction } from '@beecount/api-client'
import { cycleStart, nextMonth } from './plans'

export type HistorySlice = { start: number; rows: WorkspaceTransaction[] }
type Sources = { now: Date; accounts: WorkspaceAccount[] }

// Include income for loans and spending for mixed cards in the same account scan.
export async function readRepayments(token: string, snapshot: Sources, settings: CardSettings[], active: () => boolean, targetMonth?: string) {
  const result = new Map<string,HistorySlice>()
  const end = new Date(+snapshot.now + 1)
  const accounts = new Map(snapshot.accounts.map(a=>[a.id,a]))
  const queue = settings.filter(s=>s.mode!=='normal' && accounts.has(s.account))
  async function worker() {
    while (active()) {
      const config = queue.shift()
      if (!config) return
      const account = accounts.get(config.account)!
      const day = account.payment_due_day || config.due_day
      const mixed = config.mode==='mixed'
      const first = config.plans.map(p=>p.start).sort()[0] ?? nextMonth(snapshot.now,day)
      const anchor = targetMonth ?? nextMonth(snapshot.now,day)
      const dueMonth = (mixed || config.mode==='manual') && first>anchor ? anchor : first
      const paymentStart = cycleStart(dueMonth,day)
      const billingStart = mixed ? billWindow({...account, payment_due_day: day},dueMonth)?.start : null
      const start = billingStart && billingStart<paymentStart ? billingStart : paymentStart
      if (start>=end) {
        result.set(config.account,{start:+cycleStart(nextMonth(snapshot.now,day),day),rows:[]})
        continue
      }
      const rows: WorkspaceTransaction[] = []
      const seen = new Set<string>()
      let total: number | undefined
      try {
        do {
          const page = await fetchWorkspaceTransactions(token,{
            accountSyncId:config.account,dateFrom:start.toISOString(),
            dateTo:end.toISOString(),limit:2000,offset:rows.length,
          })
          if (!active()) return
          total ??= page.total
          if (total!==page.total || page.items.length!==Math.min(2000,total-rows.length)) throw Error('changed')
          for (const tx of page.items) {
            const id=JSON.stringify([tx.ledger_id,tx.id])
            if (seen.has(id)) throw Error('overlapping pages')
            seen.add(id)
            rows.push(tx)
          }
        } while (rows.length<total)
        result.set(config.account,{start:+start,rows})
      } catch {
        // An absent result means unknown. Never fall back to statement rows.
        continue
      }
    }
  }
  await Promise.all(Array.from({length:Math.min(queue.length,3)},worker))
  return result
}
