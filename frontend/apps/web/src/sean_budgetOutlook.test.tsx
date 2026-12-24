import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { ReadBudget, WorkspaceTransaction } from '@beecount/api-client'
import { BudgetAnalysis } from '@beecount/web-features'
import { outlook, periodMetrics } from '../../../packages/web-features/src/features/sean_budget-analysis/outlook'

const txs = [
  {category_id:'rent', amount:500, happened_at:'2026-01-01T12:00:00'},
  {category_id:'food', amount:100, happened_at:'2026-01-02T12:00:00'},
  {category_id:'food', amount:100, happened_at:'2026-01-05T12:00:00'},
] as WorkspaceTransaction[]
const month = {limit:100000, spent:70000, offset:5000, txs, name:'', id:'', nested:false}
const year = {...month,limit:200000,spent:160000,offset:10000}

it('includes today, floors cents and projects only repeated categories',()=>{
  expect(outlook(month,year,true,30,10)).toEqual({daily:1666,annual:50000,projected:-5000})
  expect(outlook(month,year,false,30,10)).toEqual({daily:1428,annual:40000,projected:-10000})
})
it('handles sparse spending, first week, last day and exhausted budgets',()=>{
  expect(outlook(month,year,true,31,6).projected).toBeNull()
  expect(outlook({...month,txs:txs.slice(0,2)},year,true,31,15).projected).toBeNull()
  expect(outlook(month,year,true,29,29).daily).toBe(35000)
  expect(outlook({...month,limit:60000},year,true,29,29)).toMatchObject({daily:0,projected:-5000})
})
it('switches all three labels for historical months',()=>{
  const budgets = [{type:'total',amount:1000,enabled:true,period:'monthly'}] as ReadBudget[]
  const render = (m:string)=>renderToStaticMarkup(<BudgetAnalysis months={[m]} day={1} current="2026-01"
    currency="CNY" mode="月" budgets={budgets} categories={[]} transactions={[]} records={[]}
    busy={false} viewer={false} save={async()=>true}/>)
  expect(render('2026-01')).toMatch(/每日可用.*月底预测.*年度累计可用/)
  expect(render('2025-12')).toMatch(/grid-cols-3.*日均支出.*实际结余.*年度累计结余/)
})

it('includes future limits in annual availability and uses prior net spending for future months',()=>{
  const periods = [{month:'2026-01',summary:{...month,spent:90000}}, {month:'2026-02',summary:month}]
  const annual = (net:boolean)=>periodMetrics('年',periods,year,year,'2026-02',net,1,10)
  // February has 18 days left, so another 360 yuan is expected.
  expect(annual(true).map(m=>m.value)).toEqual([95454,164000,1050000])
  expect(annual(false).map(m=>m.value)).toEqual([94545,104000,1040000])
  expect(annual(true).map(m=>m.label)).toEqual(['月均可用','年底预计结余','全年剩余预算'])
  expect(periodMetrics('年',periods,year,year,'2027-01',true,1,1).map(m=>m.label))
    .toEqual(['月均支出','月均结余','全年结余'])
})

it('includes zero spending but excludes pre-budget months in rolling averages across years',()=>{
  const periods = [{month:'2025-11',summary:{...month,limit:0,spent:0,offset:0}},
    {month:'2025-12',summary:{...month,spent:0,offset:0}}, {month:'2026-01',summary:month}]
  const summary = {...month,limit:200000}
  const result = periodMetrics('近12个月',periods,summary,month,'2026-01',true,1,10)
  expect(result.map(m=>m.label)).toEqual(['月均支出','月均结余','累计结余'])
  expect(result.map(m=>m.value)).toEqual([32500,67500,135000])
})

it('uses the selected leap February for daily spending and year-to-date for cumulative balance',()=>{
  const result = periodMetrics('月',[{month:'2024-02',summary:month}],month,year,'2026-01',true,10,1)
  expect(result.map(m=>m.value)).toEqual([2241,35000,50000])
})
