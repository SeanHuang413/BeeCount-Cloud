import { ordinaryRepayment, uniqueCardRows } from './ordinaryRepayment'
import { ordinaryBills } from './mixedBills'
import { transferHistory } from './transfers'
import { dueDate, project, shift } from './plans'
import type { CardSettings, WorkspaceAccount, WorkspaceTransaction as Tx } from '@beecount/api-client'
import { computeCreditCardStatementFromBalanceAndRecentRows } from '../../lib/creditCardStatement'

import type { HistorySlice } from './readRepayments'

export type CardData = {
  repayments?: Map<string,HistorySlice>
  statementError?: boolean
  plans?: CardSettings[] | null
  accounts: WorkspaceAccount[]
  rows: Tx[]
  from: Date
  now: Date
  total: number
}

export const round = (n: number) => Math.round(n * 100) / 100
const feeCategories = new Set([
  '信用卡年费', '信用卡手续费', '信用卡分期手续费', '信用卡取现手续费', '信用卡还款手续费',
  '信用卡逾期费用', '信用卡违约金', '信用卡利息', '分期手续费', '取现手续费', '循环利息',
])

export function entryKind(tx: Tx, id: string) {
  if (tx.tx_type === 'transfer') return tx.to_account_id === id ? '还款' : '取现或转出'
  return tx.tx_type === 'income' ? '退款或收入' : '消费'
}

export function analyzeCards({ accounts, rows, from, now, total, repayments, statementError, plans = [] }: CardData) {
  const truncated = total > rows.length
  const cutoff = truncated ? new Date(rows[rows.length - 1]?.happened_at).getTime() : from.getTime()
  const index = new Map(accounts.map(a => [a.id, [] as Tx[]]))
  for (const tx of uniqueCardRows(rows)) {
    const transfer = tx.tx_type === 'transfer'
    const source = transfer ? tx.from_account_id ?? tx.account_id : tx.account_id
    if (source) index.get(source)?.push(tx)
    if (transfer && tx.to_account_id && source !== tx.to_account_id) index.get(tx.to_account_id)?.push(tx)
  }

  return accounts.map(source => {
    const settings = plans?.find(p => p.account === source.id)
    const account = source.payment_due_day || !settings?.due_day ? source
      : { ...source, payment_due_day: settings.due_day }
    const transactions = index.get(account.id)!
    const balance = account.balance ?? account.initial_balance ?? 0
    const debt = round(Math.max(0, -balance))
    const credit = round(Math.max(0, balance))
    const currency = account.currency?.trim().toUpperCase() || ''
    const months = Array.from({ length: 12 }, (_, i) => ({
      date: new Date(from.getFullYear(), from.getMonth() + i, 1),
      amount: 0, items: [] as Tx[],
    }))
    const fees: Tx[] = []
    let skipped = 0
    const candidate = account.account_type === 'loan' && settings?.mode !== 'mixed' ? null : computeCreditCardStatementFromBalanceAndRecentRows({
      accountSyncId: account.id, currentBalance: balance, initialBalance: account.initial_balance,
      accountTxCount: account.tx_count, billingDay: account.billing_day, paymentDueDay: account.payment_due_day,
      rule: account.billing_day_rule, transactionsSinceCycleStart: transactions, now,
    })
    let reason = !account.billing_day ? '未设账单日' : !candidate ? '缺少账单记录' : ''
    if (candidate && truncated && !(cutoff < candidate.cycle.start.getTime())) reason = '账期流水不完整'
    const entries: Tx[] = []
    for (const tx of transactions) {
      if (tx.tx_type === 'transfer' && tx.to_account_id === (tx.from_account_id ?? tx.account_id)) continue
      const date = new Date(tx.happened_at)
      const mismatch = !!tx.currency_code && !!currency && tx.currency_code.toUpperCase() !== currency
      if (candidate && date >= candidate.cycle.start) {
        if (mismatch) reason = '账期存在异币流水'
        if (date < candidate.cycle.endExclusive) entries.push(tx)
      }
      if (tx.tx_type !== 'expense' || tx.exclude_from_stats || date > now || date < from) continue
      if (mismatch) { skipped++; continue }
      const i = (date.getFullYear() - from.getFullYear()) * 12 + date.getMonth() - from.getMonth()
      if (!months[i]) continue
      months[i].amount += tx.amount
      months[i].items.push(tx)
      if (date.getFullYear() === now.getFullYear() && feeCategories.has(tx.category_name?.trim() || '')) fees.push(tx)
    }
    if (statementError) reason = "信用卡流水读取失败"
    const statement = reason ? null : candidate
    const limit = account.credit_limit

    const slice = repayments?.get(account.id)
    const history = settings ? transferHistory(slice?.rows ?? [], account.id, currency, account.payment_due_day,
      now, slice?.start ?? NaN, settings.mode === 'mixed' ? {
        account, firstMonth: settings.plans.map(p => p.start).sort()[0] ?? '',
      } : undefined) : undefined
    if (history && settings?.mode==='mixed') {
      const credits = new Set([...history.byMonth.values()].flat().filter(tx => tx.tx_type === 'income'))
      // A repayment discount must not also reduce the next statement.
      history.bill=ordinaryBills(account,(slice?.rows??[]).filter(tx => !credits.has(tx)),now,history.cutoff)
    }
    const plan = settings && settings.currency === currency ? project(settings,now,account.payment_due_day,history) : null
    const ordinary = plans !== null && !settings && statement ? ordinaryRepayment(statement, transactions, now) : null
    const due = settings ? plan?.due ?? null : ordinary?.due ?? null
    const date = plan ? plan.date : statement?.cycle.dueDate
    const days = plan ? date ? Math.round((date.getTime()-new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime())/86400000) : null
      : statement?.cycle.daysUntilDue ?? null
    // A 30-day window can contain two payment dates, even if the first is settled.
    const next = plan && date ? shift(plan.month,1) : null
    const following = next ? dueDate(next,account.payment_due_day) : null
    const extra30 = plan && following && following <= new Date(now.getFullYear(),now.getMonth(),now.getDate()+30)
      ? plan.pending.reduce((sum,row)=>sum+(row.month===next ? row.amount : 0),0)/100 : 0
    return {
      officialDay: source.payment_due_day, history, extra30, account, currency, debt, credit, months, statement, entries, fees, reason, skipped,
      usage: limit && limit > 0 ? debt / limit * 100 : null,
      ordinary, due, days, settings, plan, date,
    }
  })
}

export type AnalyzedCard = ReturnType<typeof analyzeCards>[number]

export function displayCard(card: AnalyzedCard): AnalyzedCard {
  const month=card.plan?.calendarMonth
  if (!card.plan || !month) return card
  return {...card, due:month.due, plan:{...card.plan,...month}}
}

export function summarize(cards: AnalyzedCard[]) {
  const displayed = cards.map(displayCard).filter(card=>card.due!==null)
  const billed = cards.filter(card => card.due !== null)
  const scheduled = billed.filter(card => card.days !== null && card.due! > 0)
    .sort((a, b) => a.days! - b.days!)
  const dueWithin = (days: number) => round(scheduled.reduce((n, card) =>
    n + (card.days! <= days ? card.due! : 0), 0))
  return {
    debt: round(cards.reduce((n, card) => n + card.debt, 0)),
    due: displayed.length ? round(displayed.reduce((n, card) => n + card.due!, 0)) : null,
    week: dueWithin(7), month: round(dueWithin(30)+billed.reduce((sum,c)=>sum+c.extra30,0)), scheduled,
    missing: cards.length - displayed.length,
    undated: billed.filter(card => card.days === null && card.due! > 0).length,
  }
}
