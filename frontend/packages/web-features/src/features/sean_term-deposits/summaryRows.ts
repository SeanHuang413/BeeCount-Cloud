import type { SeanTermAccount } from '@beecount/api-client'
import { availablePrincipal, moneyCents } from './calculations'
import type { summarizeLabels } from './labels'
import type { maturityDistribution } from './reports'

export function share(amount: number, base: number) {
  return moneyCents(base) > 0 ? (100 * moneyCents(amount) / moneyCents(base)).toFixed(2) + '%' : '—'
}

export function accountRows(accounts: SeanTermAccount[], bank: string, onlyTerms: boolean) {
  const hasTerm = (a: SeanTermAccount) => a.term_principal > 0 || a.cash_balance == null
  const rows = accounts.filter(a => (bank === 'all' || a.bank_name === bank) && (!onlyTerms || hasTerm(a)))
    .sort((a, b) => Number(hasTerm(b)) - Number(hasTerm(a)))
  const totals = new Map<string, { currency: string; balance: number; term_principal: number; cash_balance: number | null }>()
  for (const a of rows) {
    const t = totals.get(a.currency) ?? { currency: a.currency, balance: 0, term_principal: 0, cash_balance: 0 }
    t.balance = availablePrincipal(t.balance, a.balance)
    t.term_principal = availablePrincipal(t.term_principal, a.term_principal)
    t.cash_balance = t.cash_balance == null || a.cash_balance == null ? null : availablePrincipal(t.cash_balance, a.cash_balance)
    totals.set(a.currency, t)
  }
  return { rows, totals: [...totals.values()] }
}

export type Month = ReturnType<typeof maturityDistribution>[number]['months'][number]

export function maturityRows(months: Month[], showAll: boolean) {
  const total = months.reduce((t, m) => ({
    count: t.count + m.items.length,
    principal: availablePrincipal(t.principal, m.principal),
    interest: availablePrincipal(t.interest, m.interest),
    unconfirmed: t.unconfirmed + m.unconfirmed,
    review: t.review + m.review,
  }), { count: 0, principal: 0, interest: 0, unconfirmed: 0, review: 0 })
  return { rows: showAll ? months : months.filter(m => m.items.length), total }
}

export function labelSections(groups: ReturnType<typeof summarizeLabels>) {
  type Section = { currency: string; rows: typeof groups; principal: number; count: number; due: number; soon: number }
  const sections = new Map<string, Section>()
  for (const row of groups) {
    const section: Section = sections.get(row.currency) ?? {
      currency: row.currency, rows: [], principal: 0, count: 0, due: 0, soon: 0,
    }
    section.rows.push(row)
    section.principal = availablePrincipal(section.principal, row.principal)
    section.count += row.count
    section.due += row.due
    section.soon += row.soon
    sections.set(row.currency, section)
  }
  return [...sections.values()]
}
