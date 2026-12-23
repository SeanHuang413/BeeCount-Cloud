import { authedGet, authedPost } from './http'

export type RecordDomain = 'term' | 'investment'
export type RecordArchive = {
  format: 'beecount-sean-records'; version: 1; domain: RecordDomain; exported_at: string
  accounts: { id: string; name: string; currency: string }[]; ledgers: Record<string, string>
  records: Record<string, Record<string, unknown>[]>
}
export type RecordImportResult = {
  applied: boolean; inserted: number; skipped: number
  tables: Record<string, { inserted: number; skipped: number }>
}
const root = '/sean-finance/record-transfer'
export const exportSeanRecords = (token: string, domain: RecordDomain) =>
  authedGet<RecordArchive>(`${root}/${domain}`, token)
export const importSeanRecords = (token: string, domain: RecordDomain, archive: RecordArchive, apply = false) =>
  authedPost<RecordImportResult>(`${root}/${domain}?apply=${apply}`, token, archive)
