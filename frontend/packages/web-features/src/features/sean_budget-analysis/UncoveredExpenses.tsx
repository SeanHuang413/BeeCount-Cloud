import { BudgetIcon } from './BudgetIcons'
import { useMemo } from 'react'
import type { WorkspaceCategory } from '@beecount/api-client'
import { amount, type analyze, type Line } from './analysis'

type Periods = ReturnType<typeof analyze>['periods']

export function groupUncovered(periods: Periods, categories: WorkspaceCategory[]) {
  const cats = new Map(categories.map(c => [c.id,c]))
  const groups = new Map<string,Line>()
  let count = 0
  let inTotal = 0
  for (const period of periods) {
    if (period.total) inTotal += period.outside
    for (const tx of period.uncovered) {
      const category = tx.category_id ? cats.get(tx.category_id) : undefined
      const id = tx.category_id ? 'id:'+tx.category_id : 'name:'+(tx.category_name?.trim() || '')
      let row = groups.get(id)
      if (!row) {
        const parent = cats.get(category?.parent_sync_id || '')?.name || category?.parent_name
        const name = category?.name || tx.category_name?.trim() || (tx.category_id?'原分类已不可用':'未分类')
        row = {id,name:parent ? parent+' / '+name : name,limit:0,spent:0,offset:0,txs:[],nested:false}
        groups.set(id,row)
      }
      row.txs.push(tx)
      row.spent += amount(tx)
      count++
    }
  }
  return {count,inTotal,rows:Array.from(groups.values()).sort((a,b)=>b.spent-a.spent || b.txs.length-a.txs.length)}
}

type Props = {
  periods: Periods
  categories: WorkspaceCategory[]
  money: (value:number)=>string
  show: (line:Line)=>void
}

export function UncoveredExpenses({periods,categories,money,show}:Props) {
  const {rows,count,inTotal} = useMemo(()=>groupUncovered(periods,categories),[periods,categories])
  const gross = periods.reduce((n,p)=>n+p.gross,0)
  const outside = periods.reduce((n,p)=>n+p.outside,0)
  const coverage = gross ? '分类覆盖率 '+((gross-outside)/gross*100).toFixed(1)+'%' : ''
  if (!count) return coverage ? <p className="text-xs text-muted-foreground">{coverage}</p> : null
  return <details className="rounded-xl border bg-card text-sm">
    <summary className="cursor-pointer px-3 py-2.5">
      <span className="inline-flex w-[calc(100%-1.5rem)] flex-wrap items-center justify-between gap-x-2 align-middle">
        <span className="font-medium">未纳入分类预算 <span className="text-xs text-muted-foreground">· {count} 笔</span></span>
        <strong className="break-all text-expense">{money(outside)}</strong>
      </span>
    </summary>
    <p className="px-3 pb-2 text-xs text-muted-foreground">
      {coverage}{inTotal>0 && ' · 其中 '+money(inTotal)+' 已计入总预算'}
    </p>
    <div className="max-h-[45dvh] divide-y overflow-y-auto overscroll-contain border-t">
      {rows.map(row=><button key={row.id} onClick={()=>show(row)}
        className="flex w-full items-center gap-2 px-3 py-3 text-left hover:bg-muted/50">
        <span className="min-w-0 flex-1 break-words"><BudgetIcon id={row.txs[0]?.category_id}/>{row.name}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{row.txs.length} 笔</span>
        <strong className="max-w-[45%] break-all text-right text-expense">{money(row.spent)}</strong>
        <span aria-hidden="true" className="text-muted-foreground">›</span>
      </button>)}
    </div>
  </details>
}
