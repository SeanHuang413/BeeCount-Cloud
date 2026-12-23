import { authedDelete, authedGet, authedPost, authedPut } from './http'

export type InvestmentKind = string
export type InvestmentPositionDraft = {
  account_link_id: string; name: string; code: string; kind: InvestmentKind; label: string
  current_price: string | null; price_date: string | null
  target_amount?: string | null; target_quantity?: string | null
}
export type InvestmentGoalProgress = { target: number; completed: number; remaining: number; percent: number; met: boolean }
export type InvestmentPosition = Omit<InvestmentPositionDraft, 'current_price' | 'target_amount' | 'target_quantity'> & {
  id: string; current_price: number | null; revision: number; currency: string; account_name: string
  quantity: number; holding_cost: number; average_cost: number | null; market_value: number | null
  unrealized_gain: number | null; unrealized_percent: number | null; realized_gain: number; dividends: number
  extra_fees: number; buy_outflow: number; total_gain: number | null; trade_count: number; review_required: boolean
  buy_quantity: number; target_amount: number | null; target_quantity: number | null
  goal_progress: { amount: InvestmentGoalProgress | null; quantity: InvestmentGoalProgress | null }
}
export type InvestmentAccount = {
  id: string; account_id: string; name: string; currency: string; revision: number
  cash_basis: number | null; cash_basis_at: string | null; review_required: boolean; recorded_total: number | null
  cash: number | null; market_value: number | null; holding_cost: number; buy_outflow: number; realized_gain: number
  unrealized_gain: number | null; dividends: number; extra_fees: number; total_gain: number | null
  calculated_total: number | null; difference: number | null; transfer_in: number; transfer_out: number
  ignored_transfers: number; missing_prices: number; cash_review_required: boolean
}
export type InvestmentTradeDraft = {
  position_id: string | null; new_position?: InvestmentPositionDraft | null
  action: 'buy' | 'sell' | 'dividend' | 'fee' | 'bonus' | 'split' | 'rights' | 'reinvest'; happened_at: string; quantity: string; unit_price: string
  fee: string; cash_amount: string; note: string
}
export type InvestmentTrade = Omit<InvestmentTradeDraft, 'quantity' | 'unit_price' | 'fee' | 'cash_amount' | 'new_position' | 'position_id'> & {
  id: string; position_id: string; revision: number; deleted: boolean; quantity: number; unit_price: number; fee: number; cash_amount: number
}
export type InvestmentData = { accounts: InvestmentAccount[]; positions: InvestmentPosition[]
  sources: { id: string; name: string; currency: string }[]; labels: string[]; trade_count: number; as_of: string }
export type InvestmentTradePage = { items: InvestmentTrade[]; total: number; offset: number; limit: number }
const base = '/sean-investments'
export const fetchInvestments = (token: string) => authedGet<InvestmentData>(base, token)
export const linkInvestmentAccount = (token: string, account_id: string, request_id: string) => authedPost<InvestmentAccount>(`${base}/accounts`, token, { account_id, request_id })
export const setInvestmentCash = (token: string, id: string, body: { request_id: string; revision: number; amount: string | null; as_of: string | null }) => authedPut<InvestmentAccount>(`${base}/accounts/${encodeURIComponent(id)}/cash-basis`, token, body)
export const createInvestmentPosition = (token: string, body: InvestmentPositionDraft & { request_id: string }) => authedPost<InvestmentPosition>(`${base}/positions`, token, body)
export const updateInvestmentPosition = (token: string, id: string, body: InvestmentPositionDraft & { request_id: string; revision: number }) => authedPut<InvestmentPosition>(`${base}/positions/${encodeURIComponent(id)}`, token, body)
export const setInvestmentGoals = (token: string, id: string, body: { request_id: string; revision: number; target_amount: string | null; target_quantity: string | null }) => authedPut<InvestmentPosition>(`${base}/positions/${encodeURIComponent(id)}/goals`, token, body)
export const createInvestmentTrade = (token: string, body: InvestmentTradeDraft & { request_id: string }) => authedPost<InvestmentTrade>(`${base}/trades`, token, body)
export const updateInvestmentTrade = (token: string, id: string, body: InvestmentTradeDraft & { request_id: string; revision: number }) => authedPut<InvestmentTrade>(`${base}/trades/${encodeURIComponent(id)}`, token, body)
export const deleteInvestmentTrade = (token: string, id: string, body: { request_id: string; revision: number }) => authedDelete<InvestmentTrade>(`${base}/trades/${encodeURIComponent(id)}`, token, body)
export const fetchInvestmentTrades = (token: string, query: { account_link_id?: string; position_id?: string; label?: string; kind?: InvestmentKind; date_from?: string; date_to?: string; offset?: number; limit?: number }) => {
  const params = new URLSearchParams(); for (const [key, value] of Object.entries(query)) if (value !== undefined) params.set(key, String(value))
  return authedGet<InvestmentTradePage>(`${base}/trades?${params}`, token)
}

export type InvestmentPriceUpdate = { position_id: string; revision: number; current_price: string; price_date: string }
export type InvestmentCapture = { id: string; month: string; captured_at: string; timezone: string; source: 'manual' | 'automatic'; data: InvestmentData }
export const updateInvestmentPrices = (token: string, body: { request_id: string; items: InvestmentPriceUpdate[] }) => authedPut<{ items: InvestmentPosition[] }>(`${base}/prices`, token, body)
export const captureInvestments = (token: string, request_id: string) => authedPost<InvestmentCapture>(`${base}/captures`, token, { request_id })
export const fetchInvestmentCaptures = (token: string, months = 12) => authedGet<{ items: InvestmentCapture[]; as_of: string; first_month: string; current_month: string; timezone: string }>(`${base}/captures?months=${months}`, token)
