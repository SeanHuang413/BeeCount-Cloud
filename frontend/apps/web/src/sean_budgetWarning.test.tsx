import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { ReadBudget, WorkspaceTransaction, BudgetRecord } from '@beecount/api-client'
import { BudgetAnalysis } from '@beecount/web-features'

const budgets = [{type:'total',amount:1000,enabled:true,period:'monthly'},
  {type:'category',amount:100,enabled:true,period:'monthly',category_id:'food',category_name:'买菜'}] as ReadBudget[]
function render(amount:number, records:BudgetRecord[]=[]) {
  const transactions = [{id:'1',tx_type:'expense',amount,category_id:'food',happened_at:'2026-02-02T12:00:00'}] as WorkspaceTransaction[]
  return renderToStaticMarkup(<BudgetAnalysis {...{budgets,transactions,records}} categories={[]} months={['2026-02']}
    current="2026-03" day={1} mode="月" currency="CNY" viewer={false} busy={false} save={async()=>true}/>)
}
it('warns on actual category excess even when the total has funds remaining',()=>{
  const html=render(130)
  expect(html).toContain('预算结余')
  expect(html).toMatch(/分类超支提醒.*买菜.*已超支.*30\.00/)
  expect(render(100)).not.toContain('分类超支提醒')
  expect(render(130,[{kind:'allocation',source:'r',month:'2026-02',valid:true,revision:'1',saved:'2026-02-10',
    parts:[{category:'food',value:3000}]}])).not.toContain('分类超支提醒')
})
