import { authedGet, authedPost } from './http'

export type BenefitEntry = {
  timestamp?: string; internal?: boolean; outgoing?: boolean
  id: string; kind: 'official'; day: string; label: string; note: string; cents: number
}
export type BenefitAccount = {
  id: string; name: string; account_type: 'social_fund' | 'insurance'; currency: string
  balance: number
  official_opening: number
  official_entries: BenefitEntry[]
}
export type BenefitChange = {
  action: 'create' | 'edit' | 'delete' | 'reconcile'; request_id: string; account_id: string
  revision: string; entry_id?: string; day?: string; label?: string; note?: string; cents?: number
}
const path = '/sean-finance/benefits'
export const fetchBenefits = (token: string) => authedGet<BenefitAccount[]>(path, token)
export const changeBenefit = (token: string, body: BenefitChange) =>
  authedPost<{ new_change_id: number; idempotency_replayed: boolean }>(path, token, body)
