import { readCardPlans, type CardSettings, type WorkspaceAccount } from '@beecount/api-client'
import { analyzeCards, displayCard } from './analysis'
import { dueDate, monthKey, project } from './plans'
import { readRepayments } from './readRepayments'

export type LoanReminders = Map<string, { date: Date; amount: number }[] | null>

// A missing key is an ordinary card. A null value must never fall back to the whole debt.
export async function readLoanReminders(token: string, rows: WorkspaceAccount[], now: Date,
  active: () => boolean, historical = false): Promise<LoanReminders> {
  const result: LoanReminders = new Map()
  const accounts = rows.filter(a => a.account_type === 'loan' || a.account_type === 'credit_card')
  if (!accounts.length) return result
  return loanEvents(token, accounts, now, active, historical, await readCardPlans(token))
}

async function loanEvents(token: string, accounts: WorkspaceAccount[], now: Date,
  active: () => boolean, historical: boolean, settings: CardSettings[]): Promise<LoanReminders> {
  const result: LoanReminders = new Map()
  const thisMonth = monthKey(now)
  const horizon = monthKey(new Date(now.getFullYear(), now.getMonth(), now.getDate()+60))
  const plans = settings.filter(p => p.mode === 'loan' ||
    accounts.some(a => a.id === p.account && a.account_type === 'loan'))
  const managed = accounts.filter(a => a.account_type === 'loan' || plans.some(p => p.account === a.id))
  const repayments = historical ? undefined : await readRepayments(token, { accounts: managed, now }, plans, active)
  const cards = analyzeCards({ accounts: managed, rows: [], total: 0, from: now, now, plans, repayments })
  for (const source of cards) {
    const { account, plan, due, date, settings: config } = displayCard(source)
    result.set(account.id, null)
    if (!plan || !date || !config || !account.currency) continue
    if (historical) {
      if (plan.loanCycles && !plan.progress.some(p => !p.rows.length)) {
        result.set(account.id, [{ date, amount: plan.current.total / 100 }])
      }
      continue
    }
    // A future first installment can start beyond the history scan for this month.
    const beforeStart = plan.loanCycles && config.plans.every(p => p.start > thisMonth)
    if (due === null && !beforeStart) continue
    const events = [{ date, amount: due ?? 0 }]
    for (const [month, cycle] of plan.loanCycles ?? []) {
      if (month <= thisMonth || month > horizon) continue
      const next = dueDate(month, account.payment_due_day)
      if (next && !cycle.unknown) events.push({ date: next,
        amount: cycle.rows.reduce((sum, row) => sum + row.amount - row.paid, 0) / 100 })
    }
    result.set(account.id, events)
  }
  return result
}

type MonthlyPlan = { date: Date; amount: number | null; kind: '信用卡' | '贷款' }

// Keep a due date in the selected calendar month even after the next cycle starts.
export async function readMonthlyPlans(token: string, accounts: WorkspaceAccount[], now: Date,
  active: () => boolean, historical: boolean) {
  const result = new Map<string, MonthlyPlan | null>()
  if (!accounts.length) return result
  const settings = await readCardPlans(token)
  const loans = await loanEvents(token, accounts, now, active, historical, settings)
  const month = monthKey(now)
  for (const [id, events] of loans) {
    const event = events?.find(e => monthKey(e.date) === month)
    result.set(id, event ? { ...event, kind: '贷款' } : null)
  }
  if (historical || !active()) return result
  const plans = settings.filter(s => !loans.has(s.account) && (s.mode === 'mixed' || s.mode === 'manual'))
  const managed = accounts.filter(a => plans.some(s => s.account === a.id))
  if (!managed.length) return result
  const repayments = await readRepayments(token, { accounts: managed, now }, plans, active, month)
  for (const card of analyzeCards({ accounts: managed, rows: [], total: 0, from: now, now, plans, repayments })) {
    const { account, settings: config, history } = card
    result.set(account.id, null)
    const date = dueDate(month, account.payment_due_day)
    if (!date || !config || !card.plan || !history) continue
    const plan = project(config, date, account.payment_due_day, history)
    if (plan.due !== null || plan.current.bill?.reason === '未出账') {
      result.set(account.id, { date, amount: plan.due, kind: '信用卡' })
    }
  }
  return result
}
