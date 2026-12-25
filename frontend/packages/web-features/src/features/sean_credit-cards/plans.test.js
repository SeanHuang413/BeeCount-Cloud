import { describe, expect, it } from 'vitest'
import { analyzeCards, displayCard, summarize } from './analysis'
import { dueDate, project, schedule } from './plans'

const p = {name:'loan',start:'2026-01',terms:36,paid:0,method:'annuity',basis:'rate',principal:10000000,value:45000,upfront:0}
const now = new Date(2026,0,18)
const settings={mode:'loan',account:'a',currency:'CNY',month:'2026-01',plans:[p]}
const data={repayments:new Map([['a',{start:0,rows:[]}]]),accounts:[{id:'a',currency:'CNY',balance:-100000,payment_due_day:25,billing_day:10}],rows:[],total:0,from:new Date(2025,1,1),now}

describe('isolated loan plans',()=>{
  it.each(['annuity','equal','interest','free','flat'])('clears %s to the cent', method=>{
    const {rows,sum}=schedule({...p,method,value:method==='free'?0:p.value})
    expect(rows.reduce((s,r)=>s+r.principal,0)).toBe(p.principal)
    expect(rows[35].balance).toBe(0)
    expect(rows[35].month).toBe('2028-12')
    expect(rows.every(r=>r.amount===r.interest+r.principal)).toBe(true)
    if(method==='free') expect(sum).toBe(p.principal)
  })
  it('computes monthly interest, inverts payments and includes fees',()=>{
    const a=schedule(p)
    expect(a.rows[0].interest).toBe(37500)
    expect(a.rows[0].amount).toBe(297469)
    expect(schedule({...p,upfront:100000}).effective).toBeGreaterThan(a.effective)
    expect(schedule({...p,basis:'total',value:a.sum}).rate).toBeCloseTo(4.5,3)
    expect(schedule({...p,basis:'payment',value:297469}).sum).toBe(297469*36)
    expect(schedule({...p,basis:'fee',method:'flat',value:1234}).sum).toBe(p.principal+1234*36)
  })
  it('does not infer historic payments or carry forward manual ordinary amounts',()=>{
    const mixed={...settings,mode:'mixed',ordinary:10000,plans:[p,p]}
    expect(project(mixed,now,25).due).toBeNull()
    expect(project(mixed,now,17).due).toBeNull()
    expect(project(settings,now,17).pending).toHaveLength(36)
    expect(project({...settings,plans:[{...p,paid:36}]},now,25).due).toBe(0)
    expect(dueDate('2028-02',31).getDate()).toBe(29)
  })
  it('overrides only configured dues, preserving statement and debt',()=>{
    const original=analyzeCards(data)[0]
    const cards=analyzeCards({...data,plans:[settings]})
    expect(cards[0].statement).toEqual(original.statement)
    expect(summarize(cards)).toMatchObject({debt:100000,due:2974.69,week:2974.69,month:2974.69})
    expect(analyzeCards({...data,plans:[{...settings,account:'b'}]})[0].due).toBe(original.due)
    expect(analyzeCards({...data,plans:null})[0].due).toBeNull()
    expect(analyzeCards({...data,plans:[{...settings,currency:'USD'}]})[0].due).toBeNull()
  })
  it('includes a second due date within 30 days after February',()=>{
    const short={...data,now:new Date(2026,1,25),plans:[settings]}
    const cards=analyzeCards(short)
    expect(summarize(cards).month).toBe(5949.38)
    expect(summarize(cards).week).toBe(2974.69)
    expect(summarize(analyzeCards({...short,plans:[{...settings,plans:[{...p,paid:2}]}]})).month).toBe(2974.69)
  })
  it('accepts fixed installments without pretending the amount is interest',()=>{
    const fixed={...p,method:'fixed',basis:'payment',principal:0,value:350000}
    expect(schedule(fixed).effective).toBeNull()
    expect(project({...settings,plans:[fixed]},now,25).due).toBe(3500)
    expect(schedule({...p,paid:37})).toBeNull()
    expect(schedule({...p,terms:0})).toBeNull()
  })
})

describe('App transfer matching',()=>{
  const fixed={...p,method:'fixed',basis:'payment',principal:0,value:300000}
  const loan={...settings,plans:[fixed]}
  const tx=(amount,id='1',fields={})=>({id,ledger_id:'L',tx_type:'transfer',from_account_id:'cash',to_account_id:'a',
    currency_code:'CNY',amount,happened_at:'2026-01-16T08:00:00',...fields})
  function card(rows,config=loan,overrides={}) {
    return analyzeCards({...data,repayments:new Map([['a',{start:0,rows}]]),plans:[config],...overrides})[0]
  }
  it('matches a unique late equal-principal debit once across December and January',()=>{
    const plan={...p,start:'2026-12',method:'equal'}
    const [first,second]=schedule(plan).rows
    const options={now:new Date(2026,11,25),accounts:[{...data.accounts[0],payment_due_day:15}]}
    const debit=tx(first.amount/100,'d',{happened_at:'2026-12-16T08:00:00'})
    const config={...loan,plans:[plan]}
    const result=card([debit,debit],config,options)
    expect(result.plan.progress[0].paid).toBe(1)
    expect(result.plan.progress[0].rows[0].parts[0].tx.id).toBe('d')
    expect(result.due).toBe(second.amount/100)
    expect(result.plan.current.records).toHaveLength(0)
    const finalPlan={...fixed,start:'2026-12',terms:1}
    const final=card([{...debit,amount:3000}],{...loan,plans:[finalPlan]},{...options,now:new Date(2027,2,1)})
    expect(final.plan.progress[0].paid).toBe(1)
    expect(card([],config,options).plan.progress[0].paid).toBe(0)
    expect(card([debit],{...config,corrections:{'2026-12':0}},options).plan.progress[0].rows[0].paid).toBe(0)
    expect(card([{...debit,amount:second.amount/100}],config,options).due).toBe(0)
    expect(card([{...debit,amount:3000}],{...loan,plans:[{...fixed,start:'2026-12'}]},options).plan.progress[0].rows[0].paid).toBe(0)
  })
  it('keeps the paid December loan on screen while scheduling January separately',()=>{
    const config={...loan,plans:[{...p,start:'2026-12',method:'equal',principal:15497162,value:28657}]}
    const rows=[tx(4674.86,'dec',{happened_at:'2026-12-15T09:00:00'})]
    const options={now:new Date(2026,11,25),accounts:[{...data.accounts[0],billing_day:null,payment_due_day:15}]}
    const c=card(rows,config,options)
    expect(displayCard(c).plan).toMatchObject({month:'2026-12',paid:467486,due:0})
    expect(summarize([c])).toMatchObject({due:0,week:0,month:4664.56})
    expect(summarize([c]).scheduled[0].due).toBe(4664.56)
    expect(displayCard(card([],config,options)).due).toBe(4674.86)
    expect(displayCard(card(rows,config,{...options,now:new Date(2027,0,1)})).due).toBe(4664.56)
  })
  it('only flags unpaid loan months after the due day, independent of billing day',()=>{
    const check=(date,day,rows=[])=>card(rows,loan,{
      now:new Date(2026,0,date,23,59),accounts:[{...data.accounts[0],billing_day:null,payment_due_day:day}],
    }).plan.pastDueMonths
    expect([...check(14,15)]).toEqual([])
    expect([...check(15,15)]).toEqual([])
    expect([...check(16,15)]).toEqual(['2026-01'])
    expect([...check(16,15,[tx(3000,'paid',{happened_at:'2026-01-15T12:00:00'})])]).toEqual([])
    expect([...check(16,null)]).toEqual([])
  })
  it('counts distinct inbound transfers once, even outside the statement cycle',()=>{
    const a=tx(1000)
    const c=card([a,a,tx(500,'2'),tx(500,'1',{ledger_id:'B'}),tx(10,'3',{tx_type:'income'}),
      tx(20,'4',{from_account_id:'a'}),tx(30,'5',{to_account_id:'cash',from_account_id:'a'}),
      tx(40,'6',{happened_at:'2026-01-19T00:00:00'})])
    expect(c.due).toBe(1000)
    expect(c.plan.current.records).toHaveLength(3)
    expect(c.plan.pending[0].amount).toBe(100000)
    expect(summarize([c]).week).toBe(1000)
  })
  it('replays edits, deletes and excess without carrying anything forward',()=>{
    expect(card([tx(3100)]).plan.active[0].paid).toBe(1)
    expect(card([tx(3100)]).plan.pending[0].amount).toBe(300000)
    expect(card([tx(1000)]).due).toBe(2000)
    expect(card([]).due).toBe(3000)
    expect(card([tx(3100)],loan,{now:new Date(2026,0,26)}).due).toBe(3000)
  })
  it('assigns payments on the boundary to one cycle including short months',()=>{
    const previous=tx(2000,'p',{happened_at:'2025-12-25T23:59:59'})
    const first=tx(1000,'a',{happened_at:'2025-12-26T00:00:00'})
    expect(card([previous,first]).due).toBe(2000)
    const c=card([tx(3000,'f',{happened_at:'2026-02-28T23:59:59'})],loan,
      {now:new Date(2026,2,1),accounts:[{...data.accounts[0],payment_due_day:31}]})
    expect(c.plan.progress[0].rows[1].paid).toBe(300000)
    expect(c.plan.progress[0].rows[0].paid).toBe(0)
    expect(c.due).toBe(3000)
  })
  it('settles mixed installments only on full payment including ordinary purchases',()=>{
    const mixed={...loan,mode:'mixed',ordinary:99999,plans:[fixed,fixed]}
    const purchase=tx(500,'p',{tx_type:'expense',account_id:'a',happened_at:'2026-01-06T08:00:00'})
    const c=card([purchase,tx(4000)],mixed)
    expect(c.due).toBe(2500)
    expect(c.plan.progress.map(p=>p.rows[0].paid)).toEqual([0,0])
    expect(c.plan.progress.every(p=>p.rows[0].partialBill)).toBe(true)
    expect(card([purchase,tx(4000)],{...mixed,plans:[{...fixed,paid:1},fixed]}).due).toBe(2500)
    expect(card([purchase,tx(3000)],{...mixed,plans:[{...fixed,paid:1},fixed]}).due).toBe(3500)
    expect(card([purchase,tx(6500)],mixed).plan.progress.map(p=>p.paid)).toEqual([1,1])
  })
  it('does not settle missing or incompatible transfers, allows explicit zero',()=>{
    expect(card([tx(3000)],loan,{repayments:new Map()}).due).toBeNull()
    expect(card([tx(3000,'1',{currency_code:'USD'})]).due).toBeNull()
    expect(card([tx(3000)],{...loan,corrections:{'2026-01':0}}).due).toBe(3000)
    expect(card([tx(3000)],{...loan,corrections:{'2026-01':50000}},{repayments:new Map()}).due).toBe(2500)
  })
  it('leaves ordinary statements alone',()=>{
    const rows=[tx(3000)]
    expect(card([tx(999)],{...loan,account:'b'},{rows,total:1}).due).toBe(analyzeCards({...data,rows,total:1})[0].due)
  })
})
