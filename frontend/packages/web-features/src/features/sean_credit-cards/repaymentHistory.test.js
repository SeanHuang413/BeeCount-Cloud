import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchWorkspaceTransactions as fetchPage } from '@beecount/api-client'
import { readRepayments } from './readRepayments'
import { analyzeCards } from './analysis'

vi.mock('@beecount/api-client',()=>({fetchWorkspaceTransactions:vi.fn()}))
beforeEach(()=>{ fetchPage.mockReset() })
const fixed = {name:'装修', start:'2025-05', terms:36, paid:0, method:'fixed', basis:'payment', value:466456, principal:0, upfront:0}
const small = {...fixed,name:'手机',start:'2026-12',value:84694}
const account={id:'a',payment_due_day:25,currency:'CNY',balance:-2275.25,billing_day:13}
const config={account:'a',currency:'CNY',month:'2026-12',mode:'loan',plans:[fixed]}
const snapshot={accounts:[account],now:new Date(2026,11,25,12),from:new Date(2026,0,1),rows:[],total:0}
const tx=(id,amount,date=new Date(2026,11,18))=>({id:String(id),ledger_id:'l',happened_at:date.toISOString(),
  tx_type:'transfer',from_account_id:'bank',to_account_id:'a',currency_code:'CNY',amount})
const read=(data,plans=[config])=>readRepayments('token',data,plans,()=>true)
const match=(rows,plans=[fixed,small])=>analyzeCards({...snapshot,repayments:new Map([['a',{start:0,rows}]]),plans:[{...config,plans}]})[0]

it('counts 20 out of 36 periods across the history boundary without extending consumption',async()=>{
  const all=Array.from({length:20},(_,i)=>tx(i,4664.56,new Date(2025,3+i,26)))
  const older=all.filter(t=>Date.parse(t.happened_at)<snapshot.from)
  const rows=all.slice(older.length)
  fetchPage.mockResolvedValue({items:all,total:all.length})
  const data={...snapshot,rows,total:rows.length}
  const repayments=await read(data)
  expect(fetchPage.mock.calls[0][1].txType).toBeUndefined()
  expect(fetchPage).toHaveBeenCalledWith('token',expect.objectContaining({accountSyncId:'a',
    dateFrom:new Date(2025,3,26).toISOString(),dateTo:new Date(+snapshot.now+1).toISOString()}))
  const c=analyzeCards({...data,repayments,plans:[config]})[0]
  expect(c.plan.progress[0].paid).toBe(20)
  expect(c.plan.pending).toHaveLength(16)
  expect(c.months).toHaveLength(12)
  expect(c.plan.progress[0].uncertain).toBe(0)
})
it('skips ordinary cards and independently reads even a recent-only plan',async()=>{
  fetchPage.mockResolvedValue({items:[],total:0})
  await read(snapshot,[])
  expect(fetchPage).not.toHaveBeenCalled()
  await read(snapshot,[{...config,plans:[small]}])
  expect(fetchPage).toHaveBeenCalledWith('token',expect.objectContaining({dateFrom:new Date(2026,10,26).toISOString()}))
  fetchPage.mockClear()
  await read(snapshot,[{...config,plans:[small,fixed]}])
  expect(fetchPage).toHaveBeenCalledTimes(1)
})
it('replaces truncated scans with all transfer pages and rejects overlaps',async()=>{
  const rows=Array.from({length:10001},(_,i)=>tx(i,1))
  fetchPage.mockImplementation((_,{offset,limit})=>({items:rows.slice(offset,offset+limit),total:rows.length}))
  const data={...snapshot,total:10002,rows:[rows[0]]}
  const repayments=await read(data)
  expect(fetchPage).toHaveBeenCalledTimes(6)
  expect(analyzeCards({...data,repayments,plans:[config]})[0].plan.current.transfers).toBe(1000100)
  rows[2000]=rows[0]
  expect((await read(data)).size).toBe(0)
})
it('never uses credit card rows as fallback when repayment history fails',async()=>{
  fetchPage.mockRejectedValue(Error('offline'))
  const data={...snapshot,rows:[tx(1,4664.56)],total:1}
  const repayments=await read(data)
  const c=analyzeCards({...data,repayments,plans:[config]})[0]
  expect(c.plan.progress[0].uncertain).toBeGreaterThan(0)
  expect(c.due).toBeNull()
  expect(c.plan.current.records).toHaveLength(0)
})
it('keeps the two streams independent when statements fail or contain unrelated transfers',async()=>{
  const payment=tx(1,846.94)
  fetchPage.mockResolvedValue({items:[payment],total:1})
  const plans=[{...config,plans:[fixed,small]}]
  const repayments=await read(snapshot,plans)
  for (const statementError of [true,false]) {
    const c=analyzeCards({...snapshot,rows:[tx(2,4664.56)],total:1,statementError,repayments,plans})[0]
    expect(c.due).toBe(4664.56)
    expect(c.plan.current.records).toEqual([payment])
    expect(c.plan.progress[1].paid).toBe(1)
  }
})
it('matches the 846.94 transfer to the second installment and retains source',()=>{
  const payment=tx(1,846.94)
  const c=match([payment,payment])
  expect(c.due).toBe(4664.56)
  const [a,b]=c.plan.progress.map(p=>p.rows.find(r=>r.month===config.month))
  expect(a.paid).toBe(0)
  expect(b.parts).toEqual([{tx:payment,cents:84694}])
  expect(b.inferred).toBe(false)
})
it('allocates one combined payment only once and marks ties as inferred',()=>{
  const c=match([tx(1,5511.5)])
  const current=c.plan.progress.map(p=>p.rows.find(r=>r.month===config.month))
  expect(current.flatMap(r=>r.parts).reduce((s,p)=>s+p.cents,0)).toBe(551150)
  expect(c.due).toBe(0)
  const tie=match([tx(1,846.94)],[small,small])
  expect(tie.plan.progress[0].rows[0].inferred).toBe(true)
  expect(tie.plan.progress[1].paid).toBe(0)
})
it('matches accumulated transfers and reserves manually covered amounts',()=>{
  expect(match([tx(1,800),tx(2,46.94)]).plan.progress[1].paid).toBe(1)
  const c=match([tx(1,846.94)],[fixed,{...small,paid:1}])
  expect(c.due).toBe(4664.56)
})

it('combines loan interest subsidies with transfers only on the receiving account',()=>{
  const income={...tx('i',46.94),account_id:'a',tx_type:'income',to_account_id:null}
  const c=match([tx('t',800),income,income,{...income,id:'other',account_id:'b'}],[small])
  expect(c.plan.current.transfers).toBe(84694)
  expect(c.plan.progress[0].paid).toBe(1)
})

it.each([9,10])('leaves only the exact shortfall after a %s subsidy',amount=>{
  const income={...tx('i',amount),account_id:'a',tx_type:'income',to_account_id:null}
  const c=match([tx('t',2990),income],[{...small,value:300000}])
  expect(c.due).toBe(10-amount)
  expect(c.plan.progress[0].paid).toBe(amount===10?1:0)
})

describe('credit installments follow the entire bill',()=>{
  const mixed={...config,mode:'mixed',plans:[{...fixed,start:small.start},small],ordinary:50000}
  const item=(id,amount,date,kind='expense')=>({...tx(id,amount,new Date(date+'T12:00:00')),tx_type:kind,account_id:'a',to_account_id:null})
  const purchase=item('food',2375.25,'2026-12-02')
  const refund=item('refund',100,'2026-12-05','income')
  const payment=tx('t',7786.75)
  const rows=[purchase,refund,payment,item('new',350,'2026-12-13')]
  function bill(items,now=snapshot.now,a=account,s=mixed) {
    return analyzeCards({...snapshot,accounts:[a],now,plans:[s],rows:items,total:items.length,
      repayments:new Map([['a',{start:0,rows:items}]])})[0]
  }
  it('credits a post-statement discount once across consecutive bills',()=>{
    const items=[purchase,refund,tx('t',7780),item('discount',6.75,'2026-12-18','income'),rows[3]]
    expect(bill(items).due).toBe(0)
    expect(bill(items,new Date(2027,0,15)).due).toBe(5861.50)
  })
  it('reads the full spending cycle and repayment interval in one account query',async()=>{
    fetchPage.mockResolvedValue({items:rows,total:rows.length})
    await read(snapshot,[mixed])
    const opts=fetchPage.mock.calls[0][1]
    expect(opts.txType).toBeUndefined()
    expect(opts.dateFrom).toBe(new Date(2026,10,13).toISOString())
    expect(opts.accountSyncId).toBe('a')
  })
  it('nets a refund, ignores legacy ordinary and never reuses payment in the next cycle',()=>{
    const c=bill([...rows,payment,purchase])
    expect(c.plan.current.ordinary).toBe(227525)
    expect(c.plan.current.total).toBe(778675)
    expect(c.due).toBe(0)
    expect(c.plan.progress.map(p=>p.paid)).toEqual([1,1])
    const jan=bill(rows,new Date(2027,0,15))
    expect(jan.plan.current.transfers).toBe(0)
    expect(jan.due).toBe(5861.50)
    expect(jan.plan.progress.map(p=>p.paid)).toEqual([1,1])
  })
  it('an exact installment amount alone cannot close a mixed installment',()=>{
    const c=bill([purchase,refund,tx('x',846.94)])
    expect(c.due).toBe(6939.81)
    expect(c.plan.progress.map(p=>p.paid)).toEqual([0,0])
    const full=bill([purchase,refund,tx('x',846.94),tx('y',6939.81)])
    expect(full.due).toBe(0)
    expect(full.plan.progress.map(p=>p.paid)).toEqual([1,1])
  })
  it('honors current-cycle rule and does not settle unbilled or incomplete statements',()=>{
    expect(bill(rows,snapshot.now,{...account,billing_day_rule:'current_cycle'}).due).toBe(350)
    expect(bill(rows,new Date(2026,11,10)).due).toBeNull()
    expect(bill(rows,snapshot.now,{...account,billing_day:null}).due).toBeNull()
    expect(bill([...rows,{...purchase,id:'fx',currency_code:'USD'}]).due).toBeNull()
  })
  it('maps earlier due days to the previous month across year boundaries',()=>{
    const c=bill([purchase,refund,payment],new Date(2027,0,4),{...account,payment_due_day:5},
      {...mixed,plans:mixed.plans.map(p=>({...p,start:'2027-01'}))})
    expect(c.plan.month).toBe('2027-01')
    expect(c.plan.current.ordinary).toBe(227525)
    expect(c.due).toBe(0)
  })
})
