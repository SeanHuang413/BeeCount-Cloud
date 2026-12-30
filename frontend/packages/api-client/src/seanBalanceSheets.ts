import { authedGet, authedPost } from './http'

export type SheetValues = {
  assets: number; debt: number; net: number; ratio: number | null
  liquid: number | null; investment: number; term: number | null; other: number | null
}
export type BalanceSheet = {
  source?: 'fill' | 'manual'; correction?: boolean
  month: string; timezone: string; observed_at: string; archived_at: string | null
  currency: string; warnings: string[]; values: SheetValues | null
  accounts: {
    id: string; name: string; currency: string; account_type: string | null
    bank_name?: string | null; card_last_four?: string | null
    balance: number; rate: number | null; principal: number | null
  }[]
}
export type SheetHistory = { first?: string | null; stale?: string[]; timezone: string; month: string; rows: BalanceSheet[] }
const base = '/sean-finance/balance-sheets'
export const fetchBalanceSheets = (token: string) => authedGet<SheetHistory>(base, token)
export const previewBalanceSheet = (token: string) => authedGet<BalanceSheet>(base + '/preview', token)
export const checkBalanceSheets = (token: string) => authedPost<{ created: number }>(base + '/check', token, {})

export type SheetOperation = {
  mode: 'fill' | 'range' | 'adjust' | 'restore'
  start?: string
  end?: string
  confirm?: string
}
type Summary = Pick<BalanceSheet, 'currency' | 'values' | 'warnings'>
export type SheetPlan = {
  version: string; first: string | null; current: string; existing: number
  rows: { month: string; before: Summary | null; after: Summary }[]
}
export const planSheets = (token: string, body: SheetOperation) =>
  authedPost<SheetPlan>(base + '/history', token, body)
