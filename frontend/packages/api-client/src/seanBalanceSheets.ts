import { authedGet, authedPost } from './http'

export type SheetValues = {
  assets: number; debt: number; net: number; ratio: number | null
  liquid: number | null; investment: number; term: number | null; other: number | null
}
export type BalanceSheet = {
  month: string; timezone: string; observed_at: string; archived_at: string | null
  currency: string; warnings: string[]; values: SheetValues | null
  accounts: {
    id: string; name: string; currency: string; account_type: string | null
    balance: number; rate: number | null; principal: number | null
  }[]
}
export type SheetHistory = { timezone: string; month: string; rows: BalanceSheet[] }
const base = '/sean-finance/balance-sheets'
export const fetchBalanceSheets = (token: string) => authedGet<SheetHistory>(base, token)
export const previewBalanceSheet = (token: string) => authedGet<BalanceSheet>(base + '/preview', token)
export const checkBalanceSheets = (token: string) => authedPost<{ created: number }>(base + '/check', token, {})
