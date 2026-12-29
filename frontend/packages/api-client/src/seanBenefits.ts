import { authedGet, authedPost } from './http'

export type BenefitEntry = {
  id: string; kind: 'manual' | 'external'; day: string; label: string; note: string; cents: number
}
export type BenefitAccount = {
  id: string; name: string; account_type: 'social_fund' | 'insurance'; currency: string
  balance: number; expected: number; opening: number; blocked: string; revision: string
  entries: BenefitEntry[]
  recent_labels?: string[]
}
export type BenefitChange = {
  action: 'create' | 'edit' | 'delete' | 'reconcile'; request_id: string; account_id: string
  revision: string; entry_id?: string; day?: string; label?: string; note?: string; cents?: number
}
const path = '/sean-finance/benefits'
export const fetchBenefits = (token: string) => authedGet<BenefitAccount[]>(path, token)
export const changeBenefit = (token: string, body: BenefitChange) =>
  authedPost<{ new_change_id: number; idempotency_replayed: boolean }>(path, token, body)
