import type { ReadBudget, WorkspaceCategory } from '@beecount/api-client'
import { type analyze, cents, monthly } from './analysis'

export function diagnose(periods: ReturnType<typeof analyze>['periods'], budgets: ReadBudget[],
  categories: WorkspaceCategory[], incomplete: boolean) {
  const plan = budgets.filter(b => monthly(b) && b.type === 'category' && b.category_id)
  const ids = new Set(plan.map(b => b.category_id))
  const cats = new Map(categories.map(c => [c.id, c]))
  const rows = plan.map(b => {
    const id = b.category_id!
    const category = cats.get(id)
    const nested = ids.has(category?.parent_sync_id || '')
    const samples = periods.flatMap((p,index) => {
      const line = p.lines.find(r => r.id === id)
      return line && line.limit > 0 ? [{month:p.month, index, limit:line.limit, spent:line.spent-line.offset}] : []
    })
    const n = samples.length
    const total = samples.reduce((s,r)=>s+r.spent,0)
    const limit = samples.reduce((s,r)=>s+r.limit,0)
    const usage = limit ? total / limit : 0
    const mean = n ? total/n : 0
    const over = samples.filter(r=>r.spent>r.limit).length
    const streak = samples.slice(-3).every((r,i)=>r.index===periods.length-3+i && r.spent>r.limit)
    const volatile = mean > 0 && Math.sqrt(samples.reduce((s,r)=>s+(r.spent-mean)**2,0)/n) >= mean*.5
    const low = samples.every(r=>r.spent <= r.limit*.5)
    const current = cents(b.amount)
    const status = incomplete ? '数据不完整' : n < 3 ? '样本不足' : streak ? '连续超支'
      : volatile ? '波动较大' : low ? '长期低使用' : usage > 1 ? '累计超支' : '正常'
    const target = n ? Math.ceil(total*105/(100*n)) : 0
    const suggested = incomplete || n < 3 || volatile || !mean ? null
      : low && target < current ? target : (streak || usage>1) && target>current ? target : current
    return {id, budgetId:b.id, name:b.category_name || category?.name || id, nested, samples,
      usage, mean:Math.round(mean), over, status, current, suggested, volatile}
  })
  const roots = rows.filter(r=>!r.nested)
  const before = roots.reduce((s,r)=>s+r.current,0)
  const after = roots.reduce((s,r)=>s+(r.suggested ?? r.current),0)
  return {rows,before,after}
}
