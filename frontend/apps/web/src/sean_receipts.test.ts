import { expect, it, vi } from 'vitest'
import { fetchWorkspaceTransactions, readBudgetAnalysis, type WorkspaceTransaction, type BudgetRecord } from '@beecount/api-client'
import { reconcile, loadReceipts } from '../../../packages/web-features/src/features/sean_budget-analysis/reconcile'
import type { Context } from '../../../packages/web-features/src/features/sean_budget-analysis/BudgetAnalysis'

vi.mock('@beecount/api-client',()=>({fetchWorkspaceTransactions:vi.fn(),readBudgetAnalysis:vi.fn()}))
const tx = (id:string, name='差旅报销')=>({id,tx_type:'income',category_name:name,amount:100,
  happened_at:'2025-02-10T12:00:00'}) as WorkspaceTransaction
const record = (source:string):BudgetRecord=>({kind:'allocation',source,valid:true,revision:'1',
  saved:'2025-02-10',month:'2025-01',parts:[{category:'food',value:10000}]})

it('separates explicit reimbursements, manual matches and ordinary income without using notes',()=>{
  const list=[tx('a'),tx('b','Reimbursement'),tx('c','其他'),{...tx('d','工资'),note:'公司报销'},
    tx('e','奖金'),{...tx('f'),tx_type:'transfer' as const}]
  const result=reconcile(list,[],[record('b'),record('c')],new Map([['b',6000],['c',10000]]),new Set())
  expect(result.pending.map(r=>r.remaining)).toEqual([10000,4000])
  expect(result.done.map(r=>r.tx.id)).toEqual(['c'])
  expect(result.other.map(r=>r.tx.id)).toEqual(['d','e'])
})
it('never marks an invalid or unverified receipt as completed',()=>{
  const result=reconcile([tx('a'),tx('b')],[],[{...record('a'),valid:false},record('b')],
    new Map([['a',10000],['b',10000]]),new Set(['2025-01']))
  expect(result.pending.map(r=>r.remaining)).toEqual([null,null])
})
it('replays all receipts from the assigned month including earlier competing claims',async()=>{
  const picker={token:'test',ledgerId:'ledger',dateFrom:'2025-02-01',dateTo:'2025-03-01'}
  const ctx={months:['2025-02'],records:[record('z')],currency:'CNY',day:1,categories:[],
    budgets:[{type:'category',enabled:true,category_id:'food',amount:200}],result:{applied:new Map()}} as unknown as Context
  vi.mocked(fetchWorkspaceTransactions).mockResolvedValueOnce({items:[tx('z')],total:1,limit:2000,offset:0})
    .mockResolvedValueOnce({items:[{...tx('expense'),tx_type:'expense',category_id:'food',amount:140,
      happened_at:'2025-01-05T12:00:00'}],total:1,limit:2000,offset:0})
  vi.mocked(readBudgetAnalysis).mockResolvedValueOnce([record('a'),record('z')])
  const result=await loadReceipts(ctx,picker,()=>true)
  expect(result.pending[0]).toMatchObject({paid:10000,applied:4000,remaining:6000})
})
