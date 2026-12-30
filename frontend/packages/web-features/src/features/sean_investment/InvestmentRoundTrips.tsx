import { RecordIcon } from '../sean_shared/RecordIcon'
import { useEffect, useState } from 'react'
import { clearReportReads, fetchInvestments, fetchInvestmentTrades, type InvestmentPosition, type InvestmentTrade } from '@beecount/api-client'
import { Button } from '@beecount/ui'
import { amount, gainColor, units } from './format'
import { monthKey } from '../sean_finance/format'
import { positionPerformance } from './positionPerformance'
import { RoundTripList } from './RoundTripList'
import { roundTrips } from './roundTrips'

type Result = ReturnType<typeof roundTrips> & { position: InvestmentPosition }

async function readHistory(token: string, position?: InvestmentPosition) {
  const positions = position ? [position] : (await fetchInvestments(token)).positions
  const expected = positions.reduce((n, p) => n + p.trade_count, 0)
  const groups = new Map<string, InvestmentTrade[]>()
  const seen = new Set<string>()
  while (seen.size < expected) {
    const page = await fetchInvestmentTrades(token, { position_id: position?.id, offset: seen.size, limit: 200 })
    if (page.total !== expected || page.offset !== seen.size || !page.items.length) throw new Error()
    for (const t of page.items) {
      if (seen.has(t.id)) throw new Error()
      seen.add(t.id)
      const group = groups.get(t.position_id) ?? []
      group.push(t)
      groups.set(t.position_id, group)
    }
  }
  return positions.map(p => {
    const trades = groups.get(p.id) ?? []
    const result = roundTrips(trades.reverse())
    if (trades.length !== p.trade_count || Math.abs(result.held - p.quantity) > 1e-8) throw new Error()
    return { ...result, position: p }
  })
}

function History({ token, position, children }: {
  token: string; position?: InvestmentPosition; children: (rows: Result[]) => React.ReactNode
}) {
  const [rows, setRows] = useState<Result[]>()
  const [failed, setFailed] = useState(false)
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let active = true
    setRows(undefined)
    setFailed(false)
    readHistory(token, position).then(value => { if (active) setRows(value) }, () => { if (active) setFailed(true) })
    return () => { active = false }
  }, [token, position, refresh])
  const reload = () => { clearReportReads('/sean-investments'); setRefresh(n => n + 1) }
  return <>
    {!position && <header className="flex items-center justify-between">
      <h1 className="text-lg font-bold md:text-2xl">做 T 分析</h1>
      <Button variant="outline" size="sm" onClick={reload}>刷新</Button>
    </header>}
    {failed ? <p role="alert">无法读取或核对完整交易记录。<Button variant="outline" onClick={reload}>重试</Button></p>
      : rows ? children(rows) : <p role="status">正在核对做 T 交易…</p>}
  </>
}

function Metrics({ items }: { items: [string, React.ReactNode, number?][] }) {
  return <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
    {items.map(([label, value, n]) => <div key={label}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={'mt-1 break-all font-semibold tabular-nums ' + gainColor(n)}>{value}</dd>
    </div>)}
  </dl>
}

function Savings({ row, compact }: { row: Result; compact?: boolean }) {
  const p = row.position
  const fields: [string, string, number?][] = [
    ['历史累计做 T 净收益（估算）', amount(row.total / 100, p.currency), row.total],
    ['本轮做 T 净收益（估算）', row.held ? amount(row.cycle / 100, p.currency) : '—', row.cycle],
    ['本轮未做 T 参考价', units(row.reference)],
    ['本轮做 T 后成本价', units(row.after)],
    ['本轮每股降本（估算）', units(row.saving), row.saving ?? undefined],
    ['本轮降本比例（估算）', row.percent == null ? '—' : row.percent.toFixed(2) + '%', row.percent ?? undefined],
  ]
  if (!compact) fields.push(['持仓数量', units(row.held)],
    ['历史摊薄成本价', units(positionPerformance(p).dilutedPrice)])
  return <div className="space-y-2 rounded-lg bg-muted/40 p-3">
    <Metrics items={fields} />
    <div className="text-xs text-muted-foreground">
      <p>定投可能被当作买回，影响收益和降本估算。历史累计已包含本轮。</p>
      {row.contributions > 0 && <p>本轮识别出 {row.contributions} 笔连续定投，按底仓处理。</p>}
      {row.pending > 0 && <p>{row.reverse ? '待买回' : '未配对买入'} {units(row.pending)}</p>}
      {!row.held ? '已清仓，本轮降本不适用。' : row.special ? '本轮有特殊份额变动，暂不估算降本。'
        : row.reverse ? '反 T 尚未全部买回，暂不估算降本。' : '本轮成本只计买卖及随单费用，不含分红和独立费用。'}
    </div>
  </div>
}

export function RoundTripDetail({ token, position }: { token: string; position: InvestmentPosition }) {
  return <History token={token} position={position}>{rows => <Savings row={rows[0]} compact />}</History>
}

const dateKey = (d: Date) => monthKey(d) + '-' + String(d.getDate()).padStart(2, '0')
const day = (t: InvestmentTrade) => dateKey(new Date(t.happened_at))
function PairList({ row }: { row: Result }) {
  const [limit, setLimit] = useState(15)
  const money = (n: number) => amount(n / 100, row.position.currency)
  return <div className="divide-y">
    {row.pairs.slice(-limit).reverse().map(p => <details className="py-3" key={p.buy.id + '/' + p.sell.id}>
      <summary className="cursor-pointer break-words"><RecordIcon kind="reinvest" />{dateKey(new Date(p.completed))} · {p.reverse ? '反' : '正'} T · {units(p.quantity)}
        <strong className={'ml-2 ' + gainColor(p.cents)}>估算 {money(p.cents)}</strong></summary>
      <div className="mt-2 space-y-2 break-all text-xs text-muted-foreground">
        {[p.buy, p.sell].map(t => <p key={t.id}><RecordIcon kind={t.action} />{t.action === 'buy' ? '买入' : '卖出'} · {new Date(t.happened_at).toLocaleString()} · 原单 {units(t.quantity)} × {units(t.unit_price)} · 费用 {amount(t.fee, row.position.currency)} {t.note}</p>)}
        <p>{p.reverse ? '反 T · 先卖出，后买回' : '正 T · 先买入，后卖出'} · {p.restored ? '持仓数量已恢复，按整段买卖配对' : '按最近未配对数量拆分'}。</p>
        <p>间隔 {Math.abs(Date.parse(day(p.sell)) - Date.parse(day(p.buy))) / 86400000} 天 · 估算毛收益 <span className={gainColor(p.cents + p.fees)}>{money(p.cents + p.fees)}</span> · 分摊费用 {money(p.fees)}</p>
      </div>
    </details>)}
    {row.pairs.length > limit && <Button variant="outline" onClick={() => setLimit(limit + 15)}>更多配对</Button>}
  </div>
}

function Trend({ months, currency }: { months: Map<string, number>; currency: string }) {
  const [range, setRange] = useState(6)
  const now = new Date()
  const end = now.getFullYear() * 12 + now.getMonth()
  const first = [...months.keys()].sort()[0]
  if (!first) return null
  const start = range === 0 ? Number(first.slice(0, 4)) * 12 + Number(first.slice(5)) - 1
    : range === -1 ? end - now.getMonth() : end - range + 1
  let total = 0
  const points = Array.from({ length: end - start + 1 }, (_, i) => {
    const key = monthKey(new Date(Math.floor((start + i) / 12), (start + i) % 12, 1))
    const value = months.get(key) ?? 0
    total += value
    return { key, value, total }
  })
  const peak = points.reduce((n, p) => Math.max(n, Math.abs(p.value), Math.abs(p.total)), 1)
  const x = (i: number) => (i + 0.5) * 600 / points.length
  const y = (v: number) => 90 - 80 * v / peak
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong>月度净收益与区间累计（估算）</strong>
      <select className="rounded border bg-background p-1" aria-label="趋势时间范围" value={range} onChange={e => setRange(Number(e.target.value))}>
        {[3, 6, 12, -1, 0].map(n => <option key={n} value={n}>{n > 0 ? '近' + n + '个月' : n ? '本年度' : '全部历史'}</option>)}
      </select>
    </div>
    <svg viewBox="0 0 600 180" className="mx-auto w-full max-w-3xl" aria-label="做 T 收益估算，柱形为月净收益，折线为区间累计">
      <path d="M0 90H600" stroke="currentColor" opacity=".25" />
      {points.map((p, i) => <path key={p.key} d={'M' + x(i) + ' 90V' + y(p.value)} className={gainColor(p.value)} stroke="currentColor" opacity=".6" strokeWidth={Math.min(36, 350 / points.length)} />)}
      <polyline fill="none" stroke="currentColor" strokeWidth="2" points={points.map((p, i) => x(i) + ',' + y(p.total)).join(' ')} />
    </svg>
    <div className="max-h-48 overflow-auto text-xs tabular-nums">
      <div className="sticky top-0 grid grid-cols-3 bg-background py-1"><span>月份</span><span>月净收益（柱）</span><span>区间累计（线）</span></div>
      {points.reverse().map(p => <div key={p.key} className="grid grid-cols-3 break-all py-1">
        <span>{p.key}</span><span className={gainColor(p.value)}>{amount(p.value / 100, currency)}</span><span className={gainColor(p.total)}>{amount(p.total / 100, currency)}</span>
      </div>)}
    </div>
  </div>
}

function Summary({ rows, currency }: { rows: Result[]; currency: string }) {
  const months = new Map<string, number>()
  const today = dateKey(new Date())
  let total = 0, reverse = 0, fees = 0, wins = 0, losses = 0, count = 0, daily = 0, year = 0
  for (const row of rows) for (const p of row.pairs) {
    const date = dateKey(new Date(p.completed))
    const month = date.slice(0, 7)
    months.set(month, (months.get(month) ?? 0) + p.cents)
    total += p.cents
    fees += p.fees
    count++
    if (p.reverse) reverse += p.cents
    if (p.cents > 0) wins++
    if (p.cents < 0) losses++
    if (date === today) daily += p.cents
    if (date.slice(0, 4) === today.slice(0, 4)) year += p.cents
  }
  const money = (v: number) => amount(v / 100, currency)
  const income = (label: string, cents: number): [string, string, number] => [label, money(cents), cents]
  return <section className="space-y-4 rounded-xl border p-3 md:p-5">
    <h2 className="font-semibold">{currency} · 做 T 收益估算 · 已完成 {count} 笔配对</h2>
    <Metrics items={[
      income('历史累计净收益（估算）', total),
      income('本轮净收益合计（估算）', rows.reduce((n, r) => n + r.cycle, 0)),
      income('今日', daily), income('本月', months.get(today.slice(0, 7)) ?? 0),
      income('本年', year), income('正 T', total - reverse), income('反 T', reverse),
      ['配对费用', money(fees)],
      ['盈利 / 亏损 / 持平', <>
        <span className={gainColor(wins)}>{wins}</span> / <span className={gainColor(-losses)}>{losses}</span> / {count - wins - losses}
      </>],
      ['胜率', count ? (100 * wins / count).toFixed(1) + '%' : '—'],
    ]} />
    <Trend months={months} currency={currency} />
  </section>
}

function Report({ rows }: { rows: Result[] }) {
  const [account, setAccount] = useState('')
  const accounts = new Map(rows.map(({ position: p }) => [p.account_link_id, p.account_name]))
  const visible = rows.filter(r => !account || r.position.account_link_id === account)
  return <>
    <select className="w-full rounded-md border bg-background p-2 sm:w-72" aria-label="投资账户" value={account} onChange={e => setAccount(e.target.value)}>
      <option value="">全部投资账户</option>
      {[...accounts].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
    {!rows.length && <p>暂无投资品种</p>}
    {[...new Set(visible.map(r => r.position.currency))].map(c => <Summary key={c} currency={c} rows={visible.filter(r => r.position.currency === c)} />)}
    {visible.length > 0 && <RoundTripList key={account} rows={visible}>{row => <>
      <Savings row={row} />
      <section className="min-w-0">
        <h3 className="font-semibold">配对明细 · {row.pairs.length} 笔</h3>
        {row.pairs.length ? <PairList row={row} /> : <p className="mt-2 text-muted-foreground">暂无已完成配对</p>}
      </section>
    </>}</RoundTripList>}
  </>
}

export function InvestmentRoundTrips({ token }: { token: string }) {
  return <main className="mx-auto max-w-[1440px] space-y-4 text-sm">
    <History token={token}>{rows => <>
      <details className="text-xs leading-6 text-muted-foreground">
        <summary className="cursor-pointer">自动配对估算 · 已计入投资盈亏，请勿重复相加。查看计算规则</summary>
        <p>每轮首笔买入为底仓。优先寻找连续买入再卖出、或连续卖出再买回后恢复原持仓的交易段，可分多笔。连续至少 3 笔买入后卖出又全数买回，优先按反 T 估算，不要求定投等额或等量。</p>
        <p>连续 3 笔等量或等额买入（成交额按分、不含手续费）辅助识别底仓。其余买卖按最近未配对数量拆分，卖出超出可配数量的部分等待买回。新增买回可能改变此前配对及收益归属月份。清仓当笔不计做 T，再买入另起一轮。按配对完成日统计，扣除双方分摊费用。历史累计包含本轮，本轮合计仅统计各品种当前未清仓周期。</p>
        本轮做 T 后成本价＝本轮买卖净投入÷持仓数量。
        本轮未做 T 参考价＝（本轮买卖净投入＋本轮配对净收益）÷持仓数量。降本比例＝每股降本÷参考价，参考价非正时不计算。历史摊薄成本包含历次清仓、分红和独立费用，口径不同。
        送股、拆合股、配股和红利再投前后的交易不跨界配对。
      </details>
      <Report rows={rows} />
    </>}</History>
  </main>
}
