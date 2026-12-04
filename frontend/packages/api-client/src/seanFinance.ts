import { authedDelete, authedGet, authedPost } from './http'

export type SeanAssetTotals = { assets: number; liabilities: number; net_worth: number }
export type SeanAssetCapture = {
  id: string; month: string; captured_at: string; timezone: string; currency: string
  totals: SeanAssetTotals; missing_currencies: string[]
  accounts: { id: string; name: string; currency: string; balance: number }[]
  rates: Record<string, number>
}
export type SeanAssetTrace = {
  month: string; currency: string; opening: SeanAssetTotals; closing: SeanAssetTotals
  increase: number; decrease: number; as_of: string; missing_currencies: string[]; unmatched_effects: number
  accounts: { id: string; name: string; currency: string; opening: number; increase: number; decrease: number; closing: number }[]
  events: { id: string; ledger_id: string; type: string; amount: number; currency: string | null; note: string; happened_at: string }[]
  event_count: number; events_truncated: boolean
}
export type SeanReimbursementClaim = {
  id: string; expense_id: string; amount: number; currency: string; note: string
  expense_note: string | null; expense_date: string | null; received: number; remaining: number; review_required: boolean
  receipts: { id: string; income_id: string; amount: number; valid: boolean; note: string | null }[]
}
export const fetchSeanAssetTrace = (token: string, month: string) => authedGet<SeanAssetTrace>(
  `/sean-finance/assets/month/${encodeURIComponent(month)}?tz_offset_minutes=${-new Date().getTimezoneOffset()}`, token)
export const fetchSeanAssetCaptures = (token: string) => authedGet<SeanAssetCapture[]>('/sean-finance/assets/captures', token)
export const saveSeanAssetCapture = (token: string, requestId: string) =>
  authedPost<SeanAssetCapture>('/sean-finance/assets/captures', token, { request_id: requestId })
export const fetchSeanClaims = (token: string, ledgerId: string) =>
  authedGet<SeanReimbursementClaim[]>(`/sean-finance/claims?ledger_id=${encodeURIComponent(ledgerId)}`, token)
export const createSeanClaim = (token: string, body: { ledger_id: string; expense_id: string; amount: string; note: string }) =>
  authedPost<{ id: string }>('/sean-finance/claims', token, body)
export const deleteSeanClaim = (token: string, id: string) => authedDelete<void>(`/sean-finance/claims/${encodeURIComponent(id)}`, token)
export const addSeanReceipt = (token: string, claimId: string, incomeId: string, amount: string) =>
  authedPost<{ id: string }>(`/sean-finance/claims/${encodeURIComponent(claimId)}/receipts`, token, { income_id: incomeId, amount })
export const deleteSeanReceipt = (token: string, claimId: string, receiptId: string) =>
  authedDelete<void>(`/sean-finance/claims/${encodeURIComponent(claimId)}/receipts/${encodeURIComponent(receiptId)}`, token)
