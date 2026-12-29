import { useEffect, useState } from 'react'
import { fetchSeanTermDeposits, type WorkspaceAccount, type SeanTermData } from '@beecount/api-client'

// Only the liquid-funds views receive these copies. Never reduce the official asset balance.
export function availableFunds(rows: WorkspaceAccount[], data: SeanTermData) {
  const sources = new Map(data.accounts.map(a => [a.id, a]))
  const active = new Set(data.items.filter(t => t.status === 'active').map(t => t.account_id))
  return rows.map(row => {
    if (row.exclude_from_total || !active.has(row.id) || row.account_type === 'deposit') return row
    const source = sources.get(row.id)
    if (!source || source.review_required || source.cash_balance == null || source.cash_balance < 0 ||
        source.currency.toUpperCase() !== (row.currency || 'CNY').toUpperCase() ||
        Math.round(source.balance * 100) !== Math.round((row.balance ?? row.initial_balance ?? 0) * 100)) {
      throw new Error('存单来源或余额需要核对')
    }
    return { ...row, account_type: 'bank_card', balance: source.cash_balance }
  })
}

export function useAvailableFunds(token: string, rows: WorkspaceAccount[]) {
  const [result, setResult] = useState<{ token: string; rows: WorkspaceAccount[]; funds: WorkspaceAccount[] | null }>()
  useEffect(() => {
    if (!token || !rows.length) return
    let current = true
    void fetchSeanTermDeposits(token).then(data => availableFunds(rows, data))
      .catch(() => null).then(funds => { if (current) setResult({ token, rows, funds }) })
    return () => { current = false }
  }, [token, rows])
  if (!rows.length) return rows
  return result?.token === token && result.rows === rows ? result.funds : undefined
}
