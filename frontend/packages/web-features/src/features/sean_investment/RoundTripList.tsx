import { RecordIcon } from '../sean_shared/RecordIcon'
import { useState, type ReactNode } from 'react'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@beecount/ui'
import type { InvestmentPosition } from '@beecount/api-client'
import type { roundTrips } from './roundTrips'
import { amount, gainColor, units } from './format'

type Result = ReturnType<typeof roundTrips> & { position: InvestmentPosition }
const pageSize = 15
const statuses = ['全部状态', '待买回', '未配对买入', '已完成', '未做 T', '已清仓']
const sortNames = ['默认排序', '累计收益 ↓', '累计收益 ↑', '本轮收益 ↓', '本轮收益 ↑', '降本比例 ↓', '降本比例 ↑']

function status(r: Result) {
  if (!r.held) return '已清仓'
  if (r.pending) return r.reverse ? '待买回' : '未配对买入'
  return r.pairs.length ? '已完成' : '未做 T'
}

function compare(a: Result, b: Result, sort: number) {
  if (!sort) {
    const rank = (r: Result) => r.reverse ? 0 : r.pairs.length ? 1 : r.held ? 2 : 3
    return rank(a) - rank(b)
  }
  if (sort <= 4 && a.position.currency !== b.position.currency)
    return a.position.currency.localeCompare(b.position.currency)
  const value = (r: Result) => sort <= 2 ? r.total : sort <= 4 ? (r.held ? r.cycle : null) : r.percent
  const x = value(a), y = value(b)
  if (x == null || y == null) return Number(x == null) - Number(y == null)
  return sort % 2 ? y - x : x - y
}

function values(r: Result) {
  const money = (n: number) => <span className={gainColor(n)}>{amount(n / 100, r.position.currency)}</span>
  return {
    total: money(r.total),
    cycle: r.held ? money(r.cycle) : '—',
    saving: <span className={gainColor(r.saving)}>{units(r.saving)}</span>,
    percent: <span className={gainColor(r.percent)}>{r.percent == null ? '—' : r.percent.toFixed(2) + '%'}</span>,
    state: <span className={'rounded-md px-2 py-1 text-xs ' + (r.reverse
      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'bg-muted text-muted-foreground')}>
      {status(r)}{r.pending ? ' ' + units(r.pending) : ''}
    </span>,
  }
}

export function RoundTripList({ rows, children }: { rows: Result[]; children: (r: Result) => ReactNode }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(statuses[0])
  const [profit, setProfit] = useState('')
  const [paired, setPaired] = useState(false)
  const [sort, setSort] = useState(0)
  const [page, setPage] = useState(1)
  const [detail, setDetail] = useState<Result>()
  const term = query.trim().toLowerCase()
  const filtered = rows.filter(r => (!paired || r.pairs.length > 0)
    && (filter === statuses[0] || status(r) === filter)
    && (!profit || (profit === 'gain' ? r.total > 0 : r.total < 0))
    && (r.position.name + ' ' + r.position.code).toLowerCase().includes(term))
    .sort((a, b) => compare(a, b, sort))
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const shown = filtered.slice((page - 1) * pageSize, page * pageSize)
  const control = 'min-w-0 rounded-md border bg-background px-2 py-2 text-sm'
  return <section className="space-y-3">
    <h2 className="font-semibold">品种做 T 分析 <span className="text-xs font-normal text-muted-foreground">共 {filtered.length} 个品种</span></h2>
    <div className="grid grid-cols-2 items-center gap-2 md:flex md:flex-wrap" onChange={() => setPage(1)}>
      <input className={control + ' col-span-2 md:w-56'} type="search" aria-label="搜索名称或代码" placeholder="搜索名称或代码" value={query} onChange={e => setQuery(e.target.value)} />
      <select className={control} aria-label="配对状态" value={filter} onChange={e => setFilter(e.target.value)}>
        {statuses.map(s => <option key={s}>{s}</option>)}
      </select>
      <select className={control} aria-label="累计盈亏" value={profit} onChange={e => setProfit(e.target.value)}>
        <option value="">全部盈亏</option><option value="gain">累计盈利</option><option value="loss">累计亏损</option>
      </select>
      <select className={control} aria-label="品种排序" value={sort} onChange={e => setSort(Number(e.target.value))}>
        {sortNames.map((s, i) => <option key={s} value={i}>{s}</option>)}
      </select>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={paired} onChange={e => setPaired(e.target.checked)} />仅看有做 T 记录</label>
    </div>
    <p className="text-xs leading-5 text-muted-foreground">收益和降本均为估算值，定投可能被识别为买回。历史累计已包含本轮。金额按币种分别排序。</p>
    {!shown.length ? <p className="py-6 text-center text-muted-foreground">没有符合条件的品种</p> : <>
      <div className="hidden overflow-x-auto rounded-xl border lg:block">
        <table className="w-full whitespace-nowrap text-right text-xs tabular-nums xl:text-sm">
          <thead className="bg-muted/60 text-muted-foreground"><tr>
            {['投资品种', '持仓数量', '历史累计收益', '本轮收益', '参考成本价', '做 T 后成本价', '每股降本', '降本比例', '状态', '操作'].map(name =>
              <th scope="col" key={name} className="px-2 py-3 font-medium first:pl-4 first:text-left last:pr-4">{name}</th>)}
          </tr></thead>
          <tbody>{shown.map(r => {
            const p = r.position, v = values(r)
            return <tr key={p.id} className="border-t hover:bg-muted/30 [&>td]:px-2 [&>td]:py-3">
              <th scope="row" className="max-w-52 whitespace-normal break-all py-3 pl-4 pr-2 text-left font-normal">
                <button className="text-left font-semibold hover:underline" onClick={() => setDetail(r)}><RecordIcon kind="reinvest" />{p.name} {p.code}</button>
                <div className="text-xs text-muted-foreground"><RecordIcon kind="investment" account={{ name: p.account_name, account_type: "investment" }} />{p.account_name} · {p.currency}</div>
              </th>
              <td>{units(r.held)}</td><td>{v.total}</td><td>{v.cycle}</td>
              <td>{units(r.reference)}</td><td>{units(r.after)}</td><td>{v.saving}</td><td>{v.percent}</td>
              <td>{v.state}</td><td><Button size="sm" variant="ghost" onClick={() => setDetail(r)}>明细</Button></td>
            </tr>
          })}</tbody>
        </table>
      </div>
      <div className="space-y-2 lg:hidden">{shown.map(r => {
        const p = r.position, v = values(r)
        return <button key={p.id} onClick={() => setDetail(r)} className="block w-full space-y-2 rounded-xl border bg-card p-3 text-left">
          <span className="flex flex-wrap items-center justify-between gap-1 break-all">
            <strong><RecordIcon kind="reinvest" />{p.name} {p.code}</strong>{v.state}
          </span>
          <span className="block break-all text-xs text-muted-foreground"><RecordIcon kind="investment" account={{ name: p.account_name, account_type: "investment" }} />{p.account_name} · {p.currency} · 持仓 {units(r.held)}</span>
          <span className="grid grid-cols-2 gap-2 break-all tabular-nums">
            {Object.entries({ 历史累计收益: v.total, 本轮收益: v.cycle, 每股降本: v.saving, 降本比例: v.percent }).map(([key, value]) =>
              <span key={key}><span className="block text-xs text-muted-foreground">{key}</span><strong>{value}</strong></span>)}
          </span>
          <span className="block text-right text-xs text-muted-foreground">查看做 T 明细 ›</span>
        </button>
      })}</div>
      {pages > 1 && <div className="flex items-center justify-center gap-3">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>上一页</Button>
        {page} / {pages}
        <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>下一页</Button>
      </div>}
    </>}
    <Dialog open={!!detail} onOpenChange={open => { if (!open) setDetail(undefined) }}>
      {detail && <DialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto overscroll-contain break-words p-4 text-sm sm:p-6">
        <DialogHeader className="min-w-0 break-all pr-6">
          <DialogTitle className="break-words pr-6">{detail.position.name} <span className="inline-block text-sm font-normal text-muted-foreground">{detail.position.code}</span></DialogTitle>
          <DialogDescription><RecordIcon kind="investment" account={{ name: detail.position.account_name, account_type: "investment" }} />{detail.position.account_name} · {detail.position.currency}</DialogDescription>
        </DialogHeader>
        {children(detail)}
      </DialogContent>}
    </Dialog>
  </section>
}
