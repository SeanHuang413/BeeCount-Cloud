import type { InvestmentKind, InvestmentPosition } from '@beecount/api-client'

export function filterInvestments(rows: InvestmentPosition[], account: string, label: string, kind: InvestmentKind | null) {
  return rows.filter(row => (account === 'all' || row.account_link_id === account)
    && (label === 'all' || (label === 'unclassified' ? !row.label : row.label === label.slice(6)))
    && (kind === null || row.kind === kind))
}
