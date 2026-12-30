import { authedGet, authedPost } from './http'

// Money in minor units, annual percentage rates in 0.0001 percentage points.
export type CardPlan = {
  name: string; start: string; terms: number; paid: number
  method: 'annuity' | 'equal' | 'interest' | 'flat' | 'free' | 'fixed'
  basis: 'rate' | 'payment' | 'total' | 'fee'
  principal: number; value: number; upfront: number
  low: number | null; high: number | null
}
export type CardSettings = {
  account: string; currency: string; revision: string
  due_day?: number | null
  mode: 'loan' | 'mixed' | 'manual' | 'normal'
  corrections?: Record<string, number>; ordinary_history?: Record<string, number>
  month: string; ordinary: number | null; plans: CardPlan[]
}
const path = '/sean-finance/card-plans'
export const readCardPlans = (token: string) => authedGet<CardSettings[]>(path, token)
export const saveCardPlans = (token: string, body: CardSettings) => authedPost<CardSettings | null>(path, token, body)
