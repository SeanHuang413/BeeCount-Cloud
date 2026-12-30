import { readCardPlans, type WorkspaceAccount, type WorkspaceTransaction } from '@beecount/api-client'
import { analyzeSortCards, ordinaryRepayment, readRepayments, uniqueCardRows } from '@beecount/web-features'
import { loadCreditCardStatementsBatch } from '../../../lib/creditStatementLoader'

export async function loadStatements(token: string, rows: WorkspaceAccount[], now = new Date()) {
  const activity = new Map<string, WorkspaceTransaction[]>()
  const statements = await loadCreditCardStatementsBatch(token, rows, now, (account, items, truncated) => {
    if (truncated || items.some(tx => tx.currency_code && account.currency &&
      tx.currency_code.toUpperCase() !== account.currency.toUpperCase())) return
    const unique = uniqueCardRows(items)
    if (unique.length === items.length) activity.set(account.id, unique)
  })
  const payments = new Map<string, { paid: number; due: number }>()
  for (const [id, statement] of Object.entries(statements)) {
    const items = activity.get(id)
    if (items && !statement.truncated) payments.set(id, ordinaryRepayment(statement, items, now))
  }
  return { statements, payments }
}

export async function loadPlans(token: string, accounts: WorkspaceAccount[], active: () => boolean, now = new Date()) {
  const settings = (await readCardPlans(token)).filter(p => p.mode !== 'normal')
  const managed = accounts.filter(a => settings.some(p => p.account === a.id))
  const repayments = await readRepayments(token, { accounts: managed, now }, settings, active)
  const cards = analyzeSortCards({ accounts: managed, now, from: now, plans: settings,
    rows: [], total: 0, repayments })
  return new Map(cards.map(({ account, plan, settings }) => {
    const cycle = plan?.calendarMonth ?? plan
    const complete = !!cycle && repayments.has(account.id) && cycle.due !== null
    return [account.id, {
      loan: settings?.mode === 'loan', day: account.payment_due_day, date: cycle?.date,
      due: complete ? cycle.due : null, paid: complete ? cycle.paid / 100 : null,
      progress: plan?.progress.map(p => ({ name: p.plan.name, terms: p.plan.terms,
        paid: repayments.has(account.id) && !p.uncertain ? p.paid : null })) ?? [],
    }]
  }))
}
