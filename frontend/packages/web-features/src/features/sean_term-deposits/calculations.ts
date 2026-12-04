import type { SeanTermDeposit } from '@beecount/api-client'

export const TERM_OPTIONS = [[3, '3 个月'], [6, '6 个月'], [12, '1 年'], [24, '2 年'], [36, '3 年'], [60, '5 年']] as const
export function termMaturity(start: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start)
  if (!match || !Number.isInteger(months) || months < 1 || months > 120) return ''
  const year = Number(match[1]), month = Number(match[2]) - 1, day = Number(match[3])
  const result = new Date(Date.UTC(year, month + months, 1))
  const last = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate()
  result.setUTCDate(Math.min(day, last))
  return result.toISOString().slice(0, 10)
}
export const estimatedInterest = (principal: number, annualRate: number, months: number) => Math.round((principal * annualRate * months / 1200 + Number.EPSILON) * 100) / 100
export const renewalPrincipal = (principal: number, interest: number, topUp: number) => Math.round((principal + interest + topUp) * 100) / 100
export const moneyCents = (value: number) => Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * 100)
export const availablePrincipal = (...parts: number[]) => parts.reduce((sum, part) => sum + moneyCents(part), 0) / 100
export const exceedsPrincipal = (principal: number, available: number) => moneyCents(principal) > moneyCents(available)
export const needsBankInterest = (start: string, months: number, end: string) => Boolean(start && end && end !== termMaturity(start, months))
export function summarizeTerms(rows: SeanTermDeposit[]) {
  const groups = new Map<string, { currency: string; principal: number; interest: number; count: number; review: number; unconfirmed: number }>()
  for (const row of rows) {
    if (row.status !== 'active') continue
    const total = groups.get(row.currency) || { currency: row.currency, principal: 0, interest: 0, count: 0, review: 0, unconfirmed: 0 }
    total.principal = availablePrincipal(total.principal, row.principal)
    if (row.expected_interest == null) total.unconfirmed++
    else total.interest = availablePrincipal(total.interest, row.expected_interest)
    total.count++; if (row.review_required) total.review++
    groups.set(row.currency, total)
  }
  return [...groups.values()]
}
