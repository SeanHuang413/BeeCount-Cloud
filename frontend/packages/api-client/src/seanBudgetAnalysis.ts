import { authedGet, authedPost } from './http'

export type BudgetEdit = {
  kind: 'allocation'
  source: string
  revision?: string
  remove?: boolean
  month?: string
  label?: string
  received?: string
  amount?: number
  parts?: { category: string; value: number }[]
}
export type BudgetRecord = BudgetEdit & { revision: string; valid: boolean; saved: string }

const path = '/sean-finance/budget-analysis'
export function readBudgetAnalysis(token: string, ledger: string, start: string, end: string,
  received?: {dateFrom: string; dateTo: string}) {
  const params = new URLSearchParams({ledger_id: ledger, start, end})
  if (received) {
    params.set('received_from', received.dateFrom)
    params.set('received_to', received.dateTo)
  }
  return authedGet<BudgetRecord[]>(path + '?' + params, token)
}
export const saveBudgetAnalysis = (token: string, ledger: string, body: BudgetEdit) =>
  authedPost<{ok: boolean}>(path, token, { ...body, ledger_id: ledger, offset: -new Date().getTimezoneOffset() })
