import { BudgetIcon } from './BudgetIcons'
import { useMemo, useState } from 'react'
import type { BudgetHistory, BudgetRecord, ReadBudget, WorkspaceCategory, WorkspaceTransaction } from '@beecount/api-client'
import { analyze, cents, monthly, planFor } from './analysis'
import { diagnose } from './diagnosis'

type Props = {
  startMonths?: ReadonlyMap<string,string>
  months:string[]; day:number; current:string; currency:string; incomplete:boolean
  transactions:WorkspaceTransaction[]; categories:WorkspaceCategory[]; budgets:ReadBudget[]
  records:BudgetRecord[]; history:BudgetHistory
}

export function BudgetDiagnosis({months, day, current, currency, incomplete, transactions,
  categories, budgets, records, history, startMonths}: Props) {
  const [sort,setSort] = useState('超支次数')
  const {rows,before,after} = useMemo(()=>{
    const result = analyze(months,day,budgets,categories,transactions,records,{current,history,startMonths})
    const active = planFor(current,day,budgets,{current,history,startMonths})
    return diagnose(result.periods,active,categories,incomplete)
  },[months.join(),day,current,budgets,categories,transactions,records,history,startMonths,incomplete])
  const fmt = new Intl.NumberFormat('zh-CN',{style:'currency',currency,minimumFractionDigits:0,maximumFractionDigits:2})
  const money = (n:number)=>fmt.format(n/100)
  const ordered = [...rows].sort((a,b)=>Number(!a.samples.length)-Number(!b.samples.length) ||
    (sort==='使用率最低' ? a.usage-b.usage : sort==='使用率最高' ? b.usage-a.usage : b.over-a.over || b.usage-a.usage))
  const versions = budgets.filter(monthly).flatMap(b=>{
    const changes = Array.isArray(history[b.id]) ? history[b.id] : []
    return changes.flatMap((v,i)=>{
      const prev = changes[i-1]
      if (prev && prev.amount===v.amount && prev.enabled===v.enabled && prev.period===v.period) return []
      const label = (item:typeof v)=>!item.enabled?'已停用':item.period!=='monthly'?'非月预算':money(cents(item.amount))
      return [{at:v.at,categoryId:b.category_id,total:b.type==='total',name:b.type==='total'?'总预算':b.category_name || b.category_id,
        change:(prev?label(prev)+' → ':'首次记录 ')+label(v)}]
    })
  }).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
  const hasAdvice = rows.some(r=>!r.nested && r.suggested!==null)
  const ranked = rows.filter(r=>r.samples.length).length
  return <section className="space-y-3 text-sm tabular-nums">
    {incomplete && <p role="status">数据不完整，已暂停额度建议，排名仅供参考。</p>}
    {records.some(r=>!r.valid) && <p>失效的报销记录未计入，请核对。</p>}
    {budgets.some(b=>monthly(b) && !history[b.id]?.length) && <p>部分预算没有历史记录，不参与历史测算。</p>}
    {rows.length ? <>
      <div className="rounded-xl border bg-card p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <span>当前分类月预算 <strong>{money(before)}</strong></span>
          {hasAdvice && <span>建议合计 <strong>{money(after)}</strong></span>}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{hasAdvice ? '父子预算只计父级 · 未建议调整的保留原额' : '满 3 期后提供预算建议'}
          {!incomplete && after!==before && ' · '+(after>before?'需增加 ':'可释放 ')+money(Math.abs(after-before))}</p>
      </div>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{ranked>1?'分类执行排行':'分类预算'}</h2>
        {ranked>1 && <select className="rounded-md border bg-background px-2 py-1.5 text-xs" aria-label="排行方式"
          value={sort} onChange={e=>setSort(e.target.value)}>
          {['超支次数','使用率最高','使用率最低'].map(v=><option key={v}>{v}</option>)}
        </select>}
      </div>
      <div className="divide-y rounded-xl border bg-card">
        {ordered.map((r,i)=>!r.samples.length ? <div key={r.id} className="flex flex-wrap items-center justify-between gap-1 px-3 py-3">
          <strong className="break-all"><BudgetIcon id={r.id}/>{r.name}</strong>
          <span className="text-xs text-muted-foreground">{money(r.current)} · {history[r.budgetId]?.length?'暂无完整周期':'缺少预算历史'}</span>
        </div> : <details key={r.id} className="px-3">
          <summary className="cursor-pointer py-2 marker:text-muted-foreground">
            <span className="inline-flex w-[calc(100%-1.5rem)] flex-wrap items-center justify-between gap-1 align-middle">
              <strong className="min-w-0 break-all">{ranked>1 && (i+1)+'. '}<BudgetIcon id={r.id}/>{r.name}</strong>
              <span className={'text-xs '+(r.status.includes('超支')?'text-expense':'text-muted-foreground')}>{!incomplete && r.samples.length<3 ? '还需 '+(3-r.samples.length)+' 期' : r.status}
                {' · '+(r.usage*100).toFixed(1)+'%'}</span>
              <span className="flex w-full flex-wrap justify-between gap-1 text-xs text-muted-foreground">
                <span>超支 {r.over}/{r.samples.length} 期</span>
                <span>{money(r.current)}{r.suggested===null ? '' : r.suggested===r.current?' · 维持原额':' → '+money(r.suggested)}</span>
              </span>
            </span>
          </summary>
          <div className="space-y-2 pb-3 text-xs">
            <p>月均净支出 {r.samples.length?money(r.mean):'—'}{r.nested?' · 已纳入父级预算':''}
              {r.volatile && r.samples.length>=3?' · 波动较大，请人工复核':''}</p>
            {r.samples.length>0 && <table className="w-full text-right">
              <thead><tr><th className="text-left">预算月</th><th>当期预算</th><th>净支出</th></tr></thead>
              <tbody>{[...r.samples].reverse().map(s=><tr key={s.month}>
                <td className="py-1 text-left">{s.month}</td><td>{money(s.limit)}</td>
                <td className={s.spent>s.limit?'text-expense':''}>{money(s.spent)}</td>
              </tr>)}</tbody>
            </table>}
          </div>
        </details>)}
      </div>
    </> : <p>暂无已启用的分类月预算。</p>}
    <details className="rounded-xl border bg-card p-3">
      <summary className="cursor-pointer font-medium">当前月预算变更记录 · 全部历史（{versions.length}）</summary>
      <div className="max-h-64 divide-y overflow-y-auto overscroll-contain text-xs">
        {versions.map((v,i)=><div key={i} className="flex flex-wrap justify-between gap-1 py-2">
          <span>{new Date(v.at).toLocaleDateString()} · <BudgetIcon id={v.categoryId} total={v.total}/>{v.name}</span><span>{v.change}</span>
        </div>)}
      </div>
    </details>
    <details className="text-xs leading-5 text-muted-foreground">
      <summary className="cursor-pointer">建议依据与计算方法</summary>
      仅统计已结束且预算生效的周期，含零消费月。使用率为报销后净支出合计除以同期历史预算合计。最近连续三期超额标为连续超支，各期使用率均不超过 50% 标为长期低使用。
      超支时考虑上调，长期低使用时考虑下调，参考额度为月均净支出加 5% 余量。少于三期、零支出或支出标准差达到均值一半时不给出调整金额。建议仅供参考，不会修改预算。
    </details>
  </section>
}
