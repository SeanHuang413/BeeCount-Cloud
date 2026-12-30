import { RecordIcon } from '../sean_shared/RecordIcon'
import { financeRequestId } from '../sean_finance/financeRequestId'
import { useRef, useState } from 'react'
import type { InvestmentPosition, InvestmentPriceUpdate } from '@beecount/api-client'
import { Button, Input } from '@beecount/ui'

export function InvestmentBatchPrices({ positions, busy, onSave }: { positions: InvestmentPosition[]; busy: boolean; onSave: (items: InvestmentPriceUpdate[], request: string) => void }) {
  const request = useRef(financeRequestId())
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [date, setDate] = useState(new Date().toLocaleDateString('sv-SE'))
  const rows = positions.filter(row => !row.review_required)
  const changed = rows.filter(row => prices[row.id] !== undefined && prices[row.id] !== '')
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (!busy && changed.length && changed.length <= 200) onSave(changed.map(row => ({ position_id: row.id, revision: row.revision, current_price: prices[row.id], price_date: date })), request.current) }}>
    <p className="text-sm text-muted-foreground">更新当前筛选下的品种，留空保留原价；每批最多 200 项，全部成功后一起保存。</p>
    {positions.length > rows.length ? <p className="text-sm text-amber-700 dark:text-amber-400">{positions.length - rows.length} 个品种的关联账户需核对，暂不提供改价。</p> : null}
    {changed.length > 200 ? <p role="alert" className="text-sm text-destructive">已填写 {changed.length} 项，请减少到 200 项以内，分批保存。</p> : null}
    <label className="block text-sm">本批价格日期<Input aria-label="批量价格日期" type="date" required max={new Date().toLocaleDateString('sv-SE')} value={date} onChange={e => setDate(e.target.value)} /></label>
    {rows.map(row => <label key={row.id} className="grid grid-cols-1 gap-2 rounded-lg border p-3 text-sm sm:grid-cols-2"><span><RecordIcon kind="investment" account={{ name: row.account_name, account_type: "investment" }} />{row.name} · {row.account_name}<small className="block text-muted-foreground">{row.currency} · 原价 {row.current_price ?? '未录入'} · {row.price_date || '无日期'}</small></span><Input aria-label={`${row.name}的新参考价`} type="number" min="0" step="0.00000001" placeholder="留空保留原价" value={prices[row.id] ?? ''} onChange={e => setPrices({ ...prices, [row.id]: e.target.value })} /></label>)}
    <Button disabled={busy || !changed.length || changed.length > 200} type="submit">{busy ? '正在保存…' : `保存 ${changed.length} 项参考现价`}</Button>
  </form>
}
