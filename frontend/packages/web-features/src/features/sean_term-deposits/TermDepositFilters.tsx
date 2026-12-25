import { CompactControls, type Control } from '../sean_finance/CompactControls'
import type { SeanTermData } from '@beecount/api-client'
import { Button } from '@beecount/ui'
import { SlidersHorizontal } from 'lucide-react'
import { availableTerms, termName } from './filters'

type Value = { bank: string; label: string; term: string; status: string }
export function TermDepositFilters({ filters, data, value, count, disabled, onChange }: { filters: Control;  data: SeanTermData; value: Value; count: number; disabled: boolean; onChange: (patch: Partial<Value>) => void }) {
  const input = 'mt-1.5 h-9 w-full min-w-0 rounded-md border bg-background px-2.5 text-sm text-foreground'
  return <section aria-label="定期存单筛选" className="rounded-xl border bg-card flex flex-wrap items-center justify-between gap-2 p-2 md:block md:px-4 md:py-3">
    <CompactControls control={filters}>
    <div className="mb-3 hidden md:flex items-center gap-2 text-xs font-medium text-muted-foreground"><SlidersHorizontal className="h-3.5 w-3.5" />筛选存单</div><fieldset disabled={disabled} className="grid grid-cols-2 gap-3 text-xs text-muted-foreground sm:grid-cols-3"><label className="col-span-2 min-w-0 sm:col-span-1">银行／账户<select className={input} aria-label="筛选银行" value={value.bank} onChange={e => onChange({ bank: e.target.value })}><option value="all">全部银行／账户</option>{[...new Set([...data.accounts.map(a => a.bank_name), ...data.items.map(d => d.bank_name)])].map(name => <option key={name}>{name}</option>)}</select></label><label className="min-w-0">标签<select className={input} aria-label="筛选定期标签" value={value.label} onChange={e => onChange({ label: e.target.value })}><option value="all">全部标签</option><option value="unclassified">未分类</option>{data.labels.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="min-w-0">存期<select className={input} aria-label="筛选定期存期" value={value.term} onChange={e => onChange({ term: e.target.value })}><option value="all">全部存期</option>{availableTerms(data.items).map(months => <option key={months} value={String(months)}>{termName(months)}</option>)}</select></label></fieldset>
    </CompactControls>
    <div className="contents md:mt-3 md:flex md:flex-wrap md:items-center md:justify-between md:gap-2 md:border-t md:pt-2.5"><div className="flex flex-wrap gap-1 max-md:order-last max-md:basis-full">{[['active', '存续中'], ['due', '已到期待处理'], ['all', '全部历史']].map(([status, name]) => <Button key={status} disabled={disabled} size="sm" className="h-7 px-2.5 text-xs" variant={value.status === status ? 'default' : 'ghost'} aria-pressed={value.status === status} onClick={() => onChange({ status })}>{name}</Button>)}</div><span className="text-xs text-muted-foreground">显示 {count} 张 · 共 {data.items.length} 张</span></div></section>
}
