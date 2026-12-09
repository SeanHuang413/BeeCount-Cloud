import type { SeanTermDeposit } from '@beecount/api-client'
import { labelKey } from './labels'

export function availableTerms(items: SeanTermDeposit[]) {
  return [...new Set(items.map(row => row.term_months))].sort((a, b) => a - b)
}

export const termName = (months: number) => months % 12 === 0 ? `${months / 12} 年` : `${months} 个月`

export function filterTerms(items: SeanTermDeposit[], bank: string, label: string, term: string) {
  return items.filter(row => (bank === 'all' || row.bank_name === bank)
    && (label === 'all' || labelKey(row) === label)
    && (term === 'all' || row.term_months === Number(term)))
}
