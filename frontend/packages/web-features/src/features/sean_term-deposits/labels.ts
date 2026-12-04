import type { SeanTermDeposit } from '@beecount/api-client'
import { availablePrincipal } from './calculations'

export const labelKey = (row: SeanTermDeposit) => row.label_id || 'unclassified'
export function termPriority(row: SeanTermDeposit) {
  if (row.status !== 'active') return 3
  if (row.days_remaining <= 0) return 0
  return row.days_remaining <= 30 ? 1 : 2
}
export function sortTermDeposits(rows: SeanTermDeposit[]) {
  return [...rows].sort((a, b) => {
    const priority = termPriority(a) - termPriority(b)
    if (priority) return priority
    const date = termPriority(a) <= 1 ? a.maturity_date.localeCompare(b.maturity_date) : b.start_date.localeCompare(a.start_date)
    return date || (b.created_at || '').localeCompare(a.created_at || '') || a.id.localeCompare(b.id)
  })
}
export function summarizeLabels(rows: SeanTermDeposit[]) {
  const groups = new Map<string, { labelId: string; name: string; currency: string; principal: number; count: number; due: number; soon: number }>()
  for (const row of rows) {
    if (row.status !== 'active') continue
    const key = `${labelKey(row)}:${row.currency}`
    const total = groups.get(key) || { labelId: labelKey(row), name: row.label_name || '未分类', currency: row.currency, principal: 0, count: 0, due: 0, soon: 0 }
    total.principal = availablePrincipal(total.principal, row.principal)
    total.count++
    if (row.days_remaining <= 0) total.due++
    else if (row.days_remaining <= 30) total.soon++
    groups.set(key, total)
  }
  return [...groups.values()].sort((a, b) => a.currency.localeCompare(b.currency) || b.principal - a.principal || a.name.localeCompare(b.name))
}
