import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { ReadBudget, WorkspaceCategory, WorkspaceTransaction } from '@beecount/api-client'
import { analyze } from '../../../packages/web-features/src/features/sean_budget-analysis/analysis'
import { groupUncovered, UncoveredExpenses } from '../../../packages/web-features/src/features/sean_budget-analysis/UncoveredExpenses'

const categories = [{id:'veg',name:'蔬菜',parent_sync_id:'food'},
  {id:'cab',name:'打车',parent_name:'交通'}, {id:'ride',name:'打车',parent_name:'出差'}] as WorkspaceCategory[]
const budgets = [{id:'all',type:'total',amount:1000,enabled:true,period:'monthly'},
  {id:'food',type:'category',category_id:'food',amount:200,enabled:true,period:'monthly'}] as ReadBudget[]
const tx = (id:string,category_id:string|null,amount:number)=>({id,category_id,amount,
  tx_type:'expense',happened_at:'2026-02-10T12:00:00'}) as WorkspaceTransaction

it('groups uncovered expenses by ID, using native cents and preserving the exact drilldown',()=>{
  const transactions = [tx('1','veg',10),tx('2','cab',10.11),{...tx('3','cab',1),native_amount:7.12},
    tx('4',null,8),tx('5','ride',2),{...tx('6','cab',10),exclude_from_budget:true},
    {...tx('7','cab',30),tx_type:'transfer' as const},{...tx('8','cab',40),tx_type:'income' as const}]
  const {periods,summary} = analyze(['2026-02'],1,budgets,categories,transactions,[])
  const {rows,count,inTotal} = groupUncovered(periods,categories)
  expect(rows.map(r=>[r.name,r.spent])).toEqual([['交通 / 打车',1723],['未分类',800],['出差 / 打车',200]])
  expect(rows[0].txs.map(t=>t.id)).toEqual(['2','3'])
  expect([count,inTotal,summary.spent]).toEqual([4,2723,3723])
  const html = renderToStaticMarkup(<UncoveredExpenses {...{periods,categories}} money={String} show={()=>{}}/>)
  expect(html).toContain('已计入总预算')
  expect(html).not.toMatch(/<details[^>]* open/)
})
it('checks category coverage in each period and never adds uncovered amounts to category spending',()=>{
  const history={food:[{at:'2026-01-01T12:00:00',period:'monthly',enabled:true,amount:200}]}
  const {periods,summary} = analyze(['2026-01','2026-02'],1,[budgets[1],{...budgets[1],id:'cab',category_id:'cab'}],categories,[
    {...tx('1','veg',25),happened_at:'2026-01-10T12:00:00'},tx('2','veg',20),tx('3','cab',40),
    {...tx('4','cab',30),happened_at:'2026-01-10T12:00:00'}
  ],[],{history,current:'2026-02'})
  expect(groupUncovered(periods,categories)).toMatchObject({count:1,inTotal:0})
  expect(groupUncovered(periods,categories).rows[0].txs.map(t=>t.id)).toEqual(['4'])
  expect(summary.spent).toBe(8500)
})
