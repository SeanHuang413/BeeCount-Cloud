import type { WorkspaceAccount } from '@beecount/api-client'

export function benefitSummary(rows: WorkspaceAccount[]) {
  const totals = new Map<string, number>()
  const accounts = rows.filter(a => a.account_type === 'social_fund' || a.account_type === 'insurance')
  for (const account of accounts) {
    const currency = (account.currency || 'CNY').toUpperCase()
    totals.set(currency, (totals.get(currency) ?? 0) + Math.round((account.balance ?? account.initial_balance ?? 0) * 100))
  }
  return { accounts, totals: Array.from(totals) }
}

export function parseCents(text: string) {
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(text.trim())
  return match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : 0
}

export function localDay(now = new Date()) {
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
}
