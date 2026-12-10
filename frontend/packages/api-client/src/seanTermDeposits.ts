import { authedGet, authedPost, authedPut } from './http'

export type SeanTermDeposit = {
  id: string; account_id: string; account_name: string; bank_name: string; currency: string; title: string
  label_id: string | null; label_name: string | null; created_at: string
  principal: number; annual_rate: number; term_months: number; start_date: string; maturity_date: string
  expected_interest: number | null; expected_total: number | null; interest_override: number | null
  interest_confirmation_required?: boolean; account_review_required?: boolean; income_review_required?: boolean; review_reasons?: string[]
  status: 'active' | 'renewed' | 'withdrawn' | 'early_withdrawn' | 'cancelled'
  revision: number; parent_id: string | null; note: string; due: boolean; days_remaining: number; review_required?: boolean
}
export type SeanTermAccount = { id: string; name: string; bank_name: string; currency: string; balance: number; term_principal: number; cash_balance: number | null; review_required: boolean }
export type SeanTermLabel = { id: string; name: string; revision: number }
export type SeanTermData = { items: SeanTermDeposit[]; accounts: SeanTermAccount[]; labels: SeanTermLabel[]; as_of: string }
export type SeanTermDraft = {
  request_id: string; title: string; account_id: string; principal: string; annual_rate: string
  label_id: string | null
  term_months: number; start_date: string; maturity_date: string | null; interest_override: string | null; note: string
}
export type SeanInterestPosting = {
  interest_action: 'create_income' | 'already_recorded'; ledger_id: string | null
  interest_category_id: string | null; interest_date: string; interest_native_amount: string | null
}
export type SeanTermRenewal = Omit<SeanTermDraft, 'principal' | 'account_id'> & SeanInterestPosting & {
  revision: number; actual_interest: string; roll_interest: string; top_up: string
}
export type SeanTermClosure = SeanInterestPosting & {
  request_id: string; revision: number; action: 'withdraw' | 'early_withdraw' | 'cancel'; actual_interest: string
  note: string
}
export type SeanTermEvent = { id: string; action: string; created_at: string
  interest_review?: { status: 'matched' | 'modified' | 'deleted' | 'unavailable'; reasons: string[] } | null
  payload: {
  before: SeanTermDeposit | null; after: SeanTermDeposit; actual_interest?: string; interest_date?: string; roll_interest?: string; top_up?: string; note?: string
  interest_income?: { transaction_id: string; ledger_id: string; amount: string; currency: string; date: string } | null
} }
const base = '/sean-finance/term-deposits'
export const fetchSeanTermDeposits = (token: string) => authedGet<SeanTermData>(base, token)
export const createSeanTermDeposit = (token: string, body: SeanTermDraft) => authedPost<SeanTermDeposit>(base, token, body)
export const updateSeanTermDeposit = (token: string, id: string, body: SeanTermDraft & { revision: number }) => authedPut<SeanTermDeposit>(`${base}/${encodeURIComponent(id)}`, token, body)
export const renewSeanTermDeposit = (token: string, id: string, body: SeanTermRenewal) => authedPost<SeanTermDeposit>(`${base}/${encodeURIComponent(id)}/renew`, token, body)
export const closeSeanTermDeposit = (token: string, id: string, body: SeanTermClosure) => authedPost<SeanTermDeposit>(`${base}/${encodeURIComponent(id)}/close`, token, body)
export const fetchSeanTermEvents = (token: string, id: string) => authedGet<SeanTermEvent[]>(`${base}/${encodeURIComponent(id)}/events`, token)
export const createSeanTermLabel = (token: string, name: string) => authedPost<SeanTermLabel>(`${base}/labels`, token, { name })
export const renameSeanTermLabel = (token: string, id: string, name: string, revision: number) => authedPut<SeanTermLabel>(`${base}/labels/${encodeURIComponent(id)}`, token, { name, revision })

export type SeanTermInterest = { id: string; deposit_id: string; title: string; bank_name: string; account_name: string; label_name: string | null; label_id: string | null; currency: string; amount: number; date: string | null; status: 'matched' | 'manual' | 'modified' | 'deleted' | 'unavailable'; reasons: string[]; transaction_id: string | null; ledger_id: string | null }
export type SeanTermNotification = { id: string; title: string; bank_name: string; maturity_date: string; days_remaining: number; principal: number; currency: string }
export const fetchSeanTermInterest = (token: string) => authedGet<{ items: SeanTermInterest[]; as_of: string }>('/sean-finance/term-reports/interest', token)
export const fetchSeanTermNotifications = (token: string) => authedGet<{ items: SeanTermNotification[]; as_of: string; today: string; timezone: string }>('/sean-finance/term-reports/notifications', token)
