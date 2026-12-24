import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { BudgetRecord, ReadBudget, WorkspaceCategory, WorkspaceTransaction } from '@beecount/api-client'
import { BudgetAnalysis } from '@beecount/web-features'
import { analyze, monthsFor } from '../../../packages/web-features/src/features/sean_budget-analysis/analysis'
import { chartRows } from '../../../packages/web-features/src/features/sean_budget-analysis/BalanceChart'
import { parseRoute } from './state/router'

const budgets = [{type:'category', enabled:true, category_id:'food',category_name:'买菜',amount:100,period:'monthly'},
  {type:'category', enabled:true, category_id:'veg',category_name:'蔬菜',amount:60,period:'monthly'}] as ReadBudget[]
const categories = [{id:'veg',parent_sync_id:'food'}, {id:'family',kind:'income',name:'家庭报销',parent_name:'幸福报销'}] as WorkspaceCategory[]
const transactions = [
  {id:'1', tx_type:'expense',category_id:'veg',amount:130,happened_at:'2026-02-03T12:00:00',exclude_from_stats:true},
  {id:'2', tx_type:'income',category_id:'family',amount:80,happened_at:'2026-03-01T12:00:00'},
  {id:'3', tx_type:'expense',category_id:'food',amount:400,happened_at:'2026-02-03T12:00:00',exclude_from_budget:true},
  {id:'4', tx_type:'transfer',category_id:'food',amount:400,happened_at:'2026-02-03T12:00:00'}
] as WorkspaceTransaction[]
const allocation: BudgetRecord = {kind:'allocation',source:'2',saved:'2026-03-01',revision:'1',valid:true,month:'2026-02',
  parts:[{category:'veg',value:2000},{category:'food',value:6000}]}
const calc = (records:BudgetRecord[])=>analyze(['2026-02','2026-03'],1,budgets,categories,transactions,records)

it('never infers reimbursements, even for family income and matching categories',()=>{
  expect(calc([]).summary).toMatchObject({spent:13000,limit:20000,offset:0})
  expect(calc([{...allocation,valid:false}]).summary.offset).toBe(0)
  expect(calc([allocation]).periods.map(p=>p.summary.offset)).toEqual([8000,0])
  expect(analyze(['2026-02'],1,budgets,categories,transactions.slice(0,1),[allocation]).summary.offset).toBe(8000)
})
it('caps overlapping targets and uses the official monthly limit across all months',()=>{
  const result=calc([allocation,{...allocation,source:'extra'}])
  expect(result.summary).toMatchObject({spent:13000,offset:13000,limit:20000})
  expect(result.periods.map(p=>p.summary.limit)).toEqual([10000,10000])
  expect(monthsFor('近12个月','2026-03','2026-03')[0]).toBe('2025-04')
  expect(monthsFor('年','2026-03','2026-03')).toEqual(['2026-01','2026-02','2026-03'])
  expect(analyze(['2026-01'],10,budgets,categories,transactions,[]).summary.spent).toBe(13000)
})
it('renders monthly and cumulative balances and signed percentages',()=>{
  expect(parseRoute('/app/sean-budget-analysis')).toMatchObject({section:'sean-budget-analysis'})
  const html=renderToStaticMarkup(<BudgetAnalysis {...{budgets,categories,transactions}} months={['2026-02']} current="2026-02"
    currency="CNY" day={1} mode="月" busy={false} viewer={false} records={[]} save={async()=>true}/>)
  for(const value of ['-30.0%','130.0%','35.0%','本月结余','年度累计结余','各分类月度支出']) expect(html).toContain(value)
  expect(html).not.toMatch(/存档|预算历史/)
  expect(html.indexOf('本月结余')).toBeLessThan(html.indexOf('各分类月度支出'))
  expect(html).toContain('<table')
  expect(html).toContain('各分类月度结余')
  expect(html).not.toMatch(/报销前|组合图|趋势分类|趋势指标/)
})
it('shows the toggle only with a reimbursement and defaults to net spending',()=>{
  const html=renderToStaticMarkup(<BudgetAnalysis {...{budgets,categories,transactions}} months={['2026-02']} current="2026-02"
    currency="CNY" day={1} mode="月" busy={false} viewer={false} records={[allocation]} save={async()=>true}/>)
  expect(html).toContain('75.0%')
  expect(html).toMatch(/<button[^>]*aria-pressed="false"[^>]*>报销前<\/button>/)
  expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>报销后<\/button>/)
})
it('keeps ten categories including zero spending in both line charts',()=>{
  const plan = Array.from({length:10},(_,i)=>({...budgets[0],category_id:'c'+i,category_name:'分类'+i}))
  const result = analyze(['2026-02','2026-03'],1,plan,[],[{...transactions[0],category_id:'c9'}],[])
  const points = chartRows(result,line=>line.spent)
  expect(Object.keys(points[0])).toHaveLength(21)
  expect(points[0]).toMatchObject({spent9:130,balance9:-30,spent0:0,balance0:100})
  expect(points[1]).toMatchObject({spent9:0,balance9:100})
})
