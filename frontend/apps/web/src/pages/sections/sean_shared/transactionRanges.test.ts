import { beforeEach, expect, it, vi } from 'vitest'
import { createReportCache } from './SeanReportCache'
import { readTransactionRange } from './transactionRanges'
import { readReportTransactions, type ReportRange } from './readReportData'
import type { WorkspaceTransaction } from '@beecount/api-client'

vi.mock('./readReportData', () => ({ REPORT_LIMIT: 10000, readReportTransactions: vi.fn() }))
const fetchRows = vi.mocked(readReportTransactions)
let cache = createReportCache()
const date = (month: number) => new Date(Date.UTC(2026,month-1,1)).toISOString()
const now = new Date(date(10))
const row = (month: number, tx_type = 'expense') => ({
  id: String(month), ledger_id:'L', tx_type, happened_at: date(month),
}) as WorkspaceTransaction
const read = (from: number, extra: ReportRange = {}, ledger = 'L', token = 'T') =>
  readTransactionRange(cache,token,ledger,now,{dateFrom:date(from), ...extra},vi.fn()).promise

beforeEach(() => {
  cache = createReportCache()
  fetchRows.mockReset().mockResolvedValue({ transactions: [], total: 0, truncated: false })
})

it('filters a complete wider scan by type and exclusive end without requesting another page', async () => {
  fetchRows.mockResolvedValueOnce({transactions:[row(9),row(8,'income'),row(7),row(6)],total:4,truncated:false})
  await read(6)
  const subset = await read(7,{dateTo:date(9),txType:'expense'})
  expect(subset?.tx).toEqual({transactions:[row(7)],total:1,truncated:false})
  expect(fetchRows).toHaveBeenCalledOnce()
})

it('requests only the missing prefix, retains newest-first order and respects the shared limit', async () => {
  fetchRows.mockResolvedValueOnce({transactions:[row(9),row(8)],total:2,truncated:false})
  await read(8)
  fetchRows.mockResolvedValueOnce({transactions:[row(7)],total:1,truncated:false})
  const result = await read(7)
  expect(fetchRows.mock.calls[1][2]).toEqual({dateFrom:date(7),dateTo:date(8)})
  expect(fetchRows.mock.calls[1][5]).toBe(9998)
  expect(result?.tx.transactions).toEqual([row(9),row(8),row(7)])
  await read(7)
  expect(fetchRows).toHaveBeenCalledTimes(2)
})

it('isolates sessions, ledgers and expense-only reads and discards invalidated data', async () => {
  await read(1,{txType:'expense'})
  await read(3)
  await read(3,{},'other')
  await read(3,{},'L','other')
  cache.clear()
  await read(4)
  expect(fetchRows).toHaveBeenCalledTimes(5)
})

it('does not derive a report from a truncated scan or an incomplete historical interval', async () => {
  fetchRows.mockResolvedValueOnce({transactions:[row(9)],total:10001,truncated:true})
  await read(1)
  await read(3,{dateTo:date(8)})
  await read(4)
  expect(fetchRows).toHaveBeenCalledTimes(3)
})

it('rejects overlapping identities instead of counting an edited transaction twice', async () => {
  fetchRows.mockResolvedValueOnce({transactions:[row(8)],total:1,truncated:false})
  await read(8)
  fetchRows.mockResolvedValueOnce({transactions:[{...row(7),id:'8'}],total:1,truncated:false})
  await expect(read(7)).rejects.toThrow('changed')
})

it('applies the remaining budget scan capacity even when history is served from a wider cache', async () => {
  fetchRows.mockResolvedValueOnce({transactions:[row(9),row(8),row(7)],total:3,truncated:false})
  await read(1)
  const result = await readTransactionRange(cache,'T','L',now,
    {dateFrom:date(1),dateTo:date(9),txType:'expense'},vi.fn(),1).promise
  expect(result?.tx).toEqual({transactions:[row(8)],total:2,truncated:true})
  expect(fetchRows).toHaveBeenCalledOnce()
})
