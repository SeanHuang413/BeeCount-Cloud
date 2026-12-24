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
export type BudgetHistory = Record<string, {
  at: string; amount: number; enabled: boolean; period: string
  type?: string | null; category_id?: string | null; deleted?: boolean
}[]>
export const readBudgetHistory = (token: string, ledger: string) =>
  authedGet<BudgetHistory>(path + '/history?' + new URLSearchParams({ledger_id: ledger, include_archived:'true'}), token)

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

// Start keys are total or category:<id>. Prefix with end: for inclusive end months.
export type BudgetStarts = { revision: string; months: Record<string,string> }
export const readBudgetStarts = (token: string, ledger: string) =>
  authedGet<BudgetStarts>(path + '/start-months?' + new URLSearchParams({ledger_id: ledger}), token)
export const saveBudgetStarts = (token: string, ledger: string, data: BudgetStarts) =>
  authedPost<BudgetStarts>(path + '/start-months', token, {...data, ledger_id:ledger, offset:-new Date().getTimezoneOffset()})
