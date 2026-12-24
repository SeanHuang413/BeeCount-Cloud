import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { ReadBudget, WorkspaceTransaction, WorkspaceCategory } from '@beecount/api-client'
import { analyze } from '../../../packages/web-features/src/features/sean_budget-analysis/analysis'
import { diagnose } from '../../../packages/web-features/src/features/sean_budget-analysis/diagnosis'
import { BudgetDiagnosis } from '../../../packages/web-features/src/features/sean_budget-analysis/BudgetDiagnosis'

const months = ['2025-12','2026-01','2026-02']
const budgets: ReadBudget[] = [{id:'a',category_id:'food',category_name:'餐饮',amount:100,type:'category',
  enabled:true,period:'monthly',start_day:1,last_change_id:1}]
const categories = [{id:'food'},{id:'veg',parent_sync_id:'food'}] as WorkspaceCategory[]
const transactions = (values:number[])=>values.map((amount,i)=>({id:String(i),tx_type:'expense',category_id:'veg',
  amount,happened_at:months[i]+'-15T12:00:00'})) as WorkspaceTransaction[]
function run(values:number[], incomplete=false, plan=budgets) {
  const {periods} = analyze(months,1,plan,categories,transactions(values),[])
  return diagnose(periods,plan,categories,incomplete)
}
it('ranks consistently high and low spending and suppresses unreliable adjustments',()=>{
  expect(run([120,120,120]).rows[0]).toMatchObject({status:'连续超支',suggested:12600,over:3})
  expect(run([40,40,40]).after).toBe(4200)
  expect(run([500,0,0]).rows[0]).toMatchObject({status:'波动较大',suggested:null})
  expect(run([120,120,120],true).rows[0].suggested).toBeNull()
  expect(run([]).rows[0].suggested).toBeNull()
})
it('does not count nested budgets twice',()=>{
  const result = run([40,40,40],false,[...budgets,{...budgets[0],id:'b',category_id:'veg'}])
  expect(result.before).toBe(10000)
  expect(result.after).toBe(4200)
})
it('shows historical limits, net reimbursements and insufficient samples in the compact view',()=>{
  const history = {a:[{at:'2026-01-15T12:00:00',amount:50,enabled:true,period:'monthly'},
    {at:'2026-02-15T12:00:00',amount:100,enabled:true,period:'monthly'}]}
  const html = renderToStaticMarkup(<BudgetDiagnosis {...{months,budgets,categories,history}} current="2026-03"
    transactions={transactions([500,50,50])} day={1} incomplete={false} currency="CNY"
    records={[{kind:'allocation',source:'r',revision:'1',valid:true,saved:'2026-02-15',month:'2026-02',
      parts:[{category:'food',value:2500}]}]}/>)
  expect(html).not.toContain('样本不足')
  expect(html).toContain('还需 1 期')
  expect(html).toContain('50.0%')
  expect(html).toContain('预算变更记录')
  expect(html).not.toContain('2025-12')
})

it('shows a new budget without an empty ranking or a false suggested total',()=>{
  const history = {a:[{at:'2026-03-01T12:00:00',amount:100,enabled:true,period:'monthly'}]}
  const html = renderToStaticMarkup(<BudgetDiagnosis {...{months,budgets,categories,history}} current="2026-03"
    transactions={[]} day={1} incomplete={false} currency="CNY" records={[]}/>)
  expect(html).toContain('暂无完整周期')
  expect(html).not.toMatch(/建议合计|0\/0|排行方式|暂不建议/)
})
