import { CompactControls, type Control } from '../sean_finance/CompactControls'
import { DashboardHelp } from '../sean_dashboard/Help'
import type { HoldingStatus } from './filters'
import { useState } from 'react'
import type { InvestmentData, InvestmentPosition } from '@beecount/api-client'
import { Button, Input } from '@beecount/ui'
import { ChevronDown, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { kindOptions } from './kinds'

export type InvestmentTradeFiltersValue = { account: string; label: string; kind: string; position: string; dateMode: 'all' | 'day' | 'range'; dateFrom: string; dateTo: string }
const control = 'h-9 w-full min-w-0 rounded-md border border-border bg-background px-2.5 text-sm'
const field = 'min-w-0 space-y-1.5 text-xs text-muted-foreground'

export function InvestmentTradeFilters({ filters, data, positions, value, disabled, total, onChange, onReset, search, mode = 'trades' }: { filters: Control;
  search?: { query: string; setQuery: (query: string) => void; status: HoldingStatus; setStatus: (value: HoldingStatus) => void }
  mode?: 'trades' | 'positions'; data: InvestmentData; positions: InvestmentPosition[]; value: InvestmentTradeFiltersValue; disabled: boolean; total: number | undefined
  onChange: (patch: Partial<InvestmentTradeFiltersValue>) => void; onReset: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const trading = mode === 'trades'
  const extra = Number(value.label !== 'all') + Number(value.kind !== 'all') + Number(value.position !== 'all')
  const active = Number(!trading && !!search?.query) + Number(!trading && !!search && search.status !== 'all') + extra + Number(value.account !== 'all') + Number(value.dateMode !== 'all')
  return <section aria-label={trading ? '投资交易筛选' : '投资持仓筛选'} className="rounded-xl border bg-card flex flex-wrap items-center justify-between gap-2 p-2 md:block md:px-4 md:py-3">
    <CompactControls control={filters}>
    <div className="mb-3 flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><SlidersHorizontal className="h-3.5 w-3.5" />{trading ? '筛选交易' : '筛选持仓'}{active ? ` · ${active} 项条件` : ''}</span><div className="flex gap-2"><Button className="hidden h-7 px-2 text-xs md:inline-flex lg:hidden" variant="ghost" aria-expanded={expanded} aria-controls="investment-extra-filters" onClick={() => setExpanded(!expanded)}>更多筛选{extra ? ` (${extra})` : ''}<ChevronDown className={`ml-1 h-3.5 w-3.5 ${expanded ? 'rotate-180' : ''}`} /></Button>{active ? <Button disabled={disabled} className="h-7 px-2 text-xs" variant="ghost" onClick={onReset}><RotateCcw className="mr-1 h-3 w-3" />重置</Button> : null}</div></div>
    <fieldset disabled={disabled} className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-12">
      {!trading && search && <label className={`${field} col-span-2 lg:col-span-3`}>品种
        <Input type="search" className={control} placeholder="搜索名称或代码" value={search.query} onChange={e => search.setQuery(e.target.value)} />
      </label>}
      <label className={`${field} lg:col-span-3`}>账户<select className={control} aria-label="筛选投资账户" value={value.account} onChange={e => onChange({ account: e.target.value, position: 'all' })}><option value="all">全部投资账户</option>{data.accounts.map(a => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select></label>
      {trading ? <label className={`${field} lg:col-span-2`}>时间<select className={control} aria-label="投资交易时间范围" value={value.dateMode} onChange={e => onChange({ dateMode: e.target.value as InvestmentTradeFiltersValue['dateMode'] })}><option value="all">全部日期</option><option value="day">某一天</option><option value="range">自定义区间</option></select></label> : null}
      <div id="investment-extra-filters" className={`${expanded ? 'contents' : 'contents md:hidden'} lg:contents`}>
        <label className={`${field} lg:col-span-2`}>标签<select className={control} aria-label="筛选投资标签" value={value.label} onChange={e => onChange({ label: e.target.value, position: 'all' })}><option value="all">全部标签</option><option value="unclassified">未分类</option>{data.labels.map(name => <option key={name} value={`label:${name}`}>{name}</option>)}</select></label>
        <label className={`${field} lg:col-span-2`}>投资类型<select className={control} aria-label="筛选投资类型" value={value.kind} onChange={e => onChange({ kind: e.target.value, position: 'all' })}><option value="all">全部类型</option>{kindOptions(data.positions).map(([key, name]) => <option key={key} value={`kind:${key}`}>{name}</option>)}</select></label>
        {trading ? <label className={`${field} col-span-2 lg:col-span-3`}>品种<select className={control} aria-label="筛选投资品种" value={value.position} onChange={e => onChange({ position: e.target.value })}><option value="all">全部品种</option>{positions.map(p => <option key={p.id} value={p.id}>{p.name}{p.code ? ` · ${p.code}` : ''}</option>)}</select></label> : null}
      </div>
      {!trading && search && <label className={`${field} lg:col-span-2`}>持仓状态
        <select className={control} value={search.status} onChange={e => search.setStatus(e.target.value as HoldingStatus)}>
          <option value="all">全部状态</option><option value="held">持有中</option>
          <option value="unpriced">待更新价格</option><option value="empty">无持仓</option>
        </select>
      </label>}
      {trading && value.dateMode !== 'all' ? <div className="col-span-2 grid grid-cols-2 gap-3 lg:col-span-5"><label className={field}>{value.dateMode === 'day' ? '交易日期' : '开始日期'}<Input className={control} aria-label={value.dateMode === 'day' ? '投资交易日期' : '投资开始日期'} type="date" value={value.dateFrom} onChange={e => onChange({ dateFrom: e.target.value })} /></label>{value.dateMode === 'range' ? <label className={field}>结束日期<Input className={control} aria-label="投资结束日期" type="date" value={value.dateTo} onChange={e => onChange({ dateTo: e.target.value })} /></label> : null}</div> : null}
    </fieldset>
    </CompactControls>
    <div className="md:mt-3 flex flex-wrap items-center justify-between gap-x-1 md:gap-x-4 gap-y-1 md:border-t md:pt-2.5 text-xs text-muted-foreground"><span>共 <strong className="font-medium text-foreground">{total ?? '—'}</strong> {trading ? '笔结果 · 最新优先' : '个投资品种'}</span><DashboardHelp title="投资数据" text={`更新于 ${new Date(data.as_of).toLocaleString()}。`}/></div>
  </section>
}
