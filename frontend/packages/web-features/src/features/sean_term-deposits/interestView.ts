import type { SeanTermInterest as Entry } from '@beecount/api-client'
import { availablePrincipal } from './calculations'
import { summarizeInterest } from './reports'

function bucket(items: Entry[]) {
  const { matched = 0, manual = 0 } = summarizeInterest(items)[0] ?? {}
  return { items, matched, manual, total: availablePrincipal(matched, manual) }
}

export function interestView(items: Entry[], year: string, bank: string, label: string) {
  const scoped = items.filter(r => (bank === 'all' || r.bank_name === bank) &&
    (label === 'all' || (label === 'unclassified' ? !r.label_id : r.label_id === label)))
  const undated = scoped.filter(r => !r.date)
  const dated = scoped.filter(r => r.date && (year === 'all' || r.date.startsWith(year + '-')))
  const review = dated.filter(r => r.status !== 'matched' && r.status !== 'manual')
  const paid = dated.filter(r => r.status === 'matched' || r.status === 'manual')
  const groups = summarizeInterest(paid).map(({ currency }) => {
    const rows = paid.filter(r => r.currency === currency)
    const accounts = new Map<string, Entry[]>()
    const months: Entry[][] = Array.from({ length: 12 }, () => [])
    for (const row of rows) {
      const key = JSON.stringify([row.bank_name, row.account_name])
      if (!accounts.has(key)) accounts.set(key, [])
      accounts.get(key)!.push(row)
      months[Number(row.date!.slice(5, 7)) - 1].push(row)
    }
    return {
      currency, ...bucket(rows), months: months.map(bucket),
      matchedRows: rows.filter(r => r.status === 'matched'),
      manualRows: rows.filter(r => r.status === 'manual'),
      banks: [...accounts].map(([key, entries]) => ({ key, ...bucket(entries) }))
        .sort((a, b) => b.total - a.total),
    }
  })
  return { groups, review, undated }
}

export type InterestGroup = ReturnType<typeof interestView>['groups'][number]
