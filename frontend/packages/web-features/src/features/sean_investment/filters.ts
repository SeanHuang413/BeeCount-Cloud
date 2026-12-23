import type { InvestmentKind, InvestmentPosition } from '@beecount/api-client'

export function filterInvestments(rows: InvestmentPosition[], account: string, label: string, kind: InvestmentKind | null) {
  return rows.filter(row => (account === 'all' || row.account_link_id === account)
    && (label === 'all' || (label === 'unclassified' ? !row.label : row.label === label.slice(6)))
    && (kind === null || row.kind === kind))
}

export type HoldingStatus = 'all' | 'held' | 'unpriced' | 'empty'

export function matchHoldings(rows: InvestmentPosition[], query: string, status: HoldingStatus) {
  const term = query.trim().toLowerCase()
  return rows.filter(row => {
    if (term && !row.name.toLowerCase().includes(term) && !row.code?.toLowerCase().includes(term)) return false
    if (status === 'held') return row.quantity > 0
    if (status === 'empty') return row.quantity === 0
    if (status === 'unpriced') return row.quantity > 0 && row.market_value == null
    return true
  })
}
