import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { ReadBudget, BudgetRecord, WorkspaceCategory, WorkspaceTransaction } from '@beecount/api-client'
import { analyze, combine } from '../../../packages/web-features/src/features/sean_budget-analysis/analysis'
import { BudgetTrace, traceRows } from '../../../packages/web-features/src/features/sean_budget-analysis/BudgetTrace'

const budgets = ['parent','a','b'].map(id=>({id,type:'category',category_id:id,
  amount:id==='parent'?200:100,enabled:true,period:'monthly'})) as ReadBudget[]
const categories = ['a','b'].map(id=>({id,parent_sync_id:'parent'})) as WorkspaceCategory[]
const txs = ['a','b'].map(id=>({id,category_id:id,tx_type:'expense',amount:60,
  happened_at:'2026-02-15T12:00:00'})) as WorkspaceTransaction[]
const receipt:BudgetRecord = {kind:'allocation',source:'r',saved:'2026-03-01',month:'2026-02',label:'差旅报销',
  revision:'1',valid:true,parts:[{category:'parent',value:6000},{category:'a',value:6000}]}

it('reserves child credit before parent credit and reconciles source amounts without duplicates',()=>{
  const result = analyze(['2026-01','2026-02'],1,budgets,categories,txs,[receipt])
  expect(result.summary).toMatchObject({limit:40000,spent:12000,offset:12000})
  expect(result.applied.get('r')).toBe(12000)
  for (const r of [result.summary,...result.lines]) {
    const rows = traceRows(result.periods,r.id)
    expect(rows.map(p=>p.month)).toEqual(['2026-02','2026-01'])
    expect(combine(rows.map(p=>p.line))).toMatchObject({limit:r.limit,spent:r.spent,offset:r.offset})
    const line=rows[0].line
    expect(line.credits?.reduce((n,c)=>n+c.value,0)).toBe(line.offset)
  }
  const rows = traceRows(result.periods,'')
  const html = renderToStaticMarkup(<BudgetTrace trace={{title:'明细',rows,direct:true}} net money={String} close={()=>{}}/>)
  expect(html.match(/差旅报销/g)).toHaveLength(1)
  expect(html).toContain('12000')
})

it('keeps closed months and leaves a gap before recreation',()=>{
  const event = (m:number,amount:number,deleted=false)=>({at:'2026-0'+m+'-05T12:00:00',type:'category',
    category_id:'a',period:'monthly',enabled:!deleted,amount,deleted})
  const history={old:[event(1,50),event(2,70),event(3,70,true)],a:[event(4,100)]}
  const result=analyze(['2026-01','2026-02','2026-03','2026-04'],1,[budgets[1]],categories,txs,[],
    {history,current:'2026-04'})
  expect(result.periods.map(p=>p.summary.limit)).toEqual([5000,7000,0,10000])
  expect(result.summary.spent).toBe(6000)
  expect(traceRows(result.periods,'a').map(r=>r.month)).toEqual(['2026-04','2026-02','2026-01'])
})
