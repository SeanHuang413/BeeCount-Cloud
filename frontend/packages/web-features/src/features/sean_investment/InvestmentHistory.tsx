import { useCallback, useEffect, useRef, useState } from 'react'
import { captureInvestments, fetchInvestmentCaptures, type InvestmentCapture } from '@beecount/api-client'
import { Button, Card, CardHeader, CardTitle, CardContent, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@beecount/ui'
import { ReportHelp } from '../../lib/ReportHelp'
import { InvestmentTrendChart } from './InvestmentTrendChart'
import { amount, gainColor } from './format'
import { investmentChartMonths, investmentHistory, investmentPriceCoverage } from './history'

export function InvestmentHistory({ token, account }: { token: string; account: string }) {
  const [rows, setRows] = useState<InvestmentCapture[]>([]), [months, setMonths] = useState(12), [currency, setCurrency] = useState('CNY')
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [detail, setDetail] = useState<InvestmentCapture | null>(null)
  const [loading, setLoading] = useState(false), [period, setPeriod] = useState({ current_month: '', first_month: '', timezone: '' })
  const generation = useRef(0), guard = useRef(false), request = useRef<string | null>(null)
  const load = useCallback(async () => {
    const id = ++generation.current; setError(''); setLoading(true)
    try { const data = await fetchInvestmentCaptures(token, months); if (id === generation.current) { setRows(data.items); setPeriod({ current_month: data.current_month || '', first_month: data.first_month || '', timezone: data.timezone || '' }) } }
    catch (e) { if (id === generation.current) { setRows([]); setError(e instanceof Error ? e.message : '投资快照读取失败') } }
    finally { if (id === generation.current) setLoading(false) }
  }, [token, months])
  useEffect(() => { setRows([]); setDetail(null); void load(); return () => { generation.current++ } }, [load])
  const currencies = [...new Set(rows.flatMap(row => row.data.accounts.filter(a => account === 'all' || a.id === account).map(a => a.currency)))].sort()
  const selectedCurrency = currencies.includes(currency) ? currency : currencies[0] || 'CNY'
  const points = investmentHistory(rows, account, selectedCurrency)
  const chartPoints = investmentChartMonths(points, months, period.current_month || new Date())
  const save = async () => {
    if (guard.current) return; guard.current = true; setBusy(true); setError('')
    const id = generation.current
    try { request.current ||= crypto.randomUUID(); await captureInvestments(token, request.current); request.current = null; if (id === generation.current) await load() }
    catch (e) { if (id === generation.current) setError(e instanceof Error ? e.message : '采集失败，请重试') }
    finally { guard.current = false; setBusy(false) }
  }
  const latest = points[points.length - 1]
  const metric = (label: string, value: number | null, color = '') => <div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-1 break-words font-mono text-lg font-semibold tabular-nums sm:text-xl ${color}`}>{amount(value, selectedCurrency)}</p></div>
  return <Card><CardHeader className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle>投资快照与趋势</CardTitle><div className="flex flex-wrap items-center gap-2"><select disabled={busy} aria-label="投资趋势范围" className="h-9 rounded-md border bg-background px-2 text-sm" value={months} onChange={e => setMonths(Number(e.target.value))}>{[3, 6, 12].map(n => <option key={n} value={n}>近 {n} 个月</option>)}</select><select disabled={busy} aria-label="投资趋势币种" className="h-9 rounded-md border bg-background px-2 text-sm" value={selectedCurrency} onChange={e => setCurrency(e.target.value)}>{(currencies.length ? currencies : ['CNY']).map(c => <option key={c}>{c}</option>)}</select><Button size="sm" variant="outline" disabled={busy || loading} onClick={() => void save()}>{busy ? '正在采集…' : '采集当前投资'}</Button><ReportHelp label="投资快照与趋势说明" text="按上方账户筛选，标签和类型筛选不影响本区。每月显示最后一次真实采集；启用后每日接近午夜采集，不补造历史。参考价沿用所填价格日期，盈亏为累计值。仅一个采集月份时展示快照；两个及以上月份展示趋势，未采集月份保持断点。" /></div></div></CardHeader>
    <CardContent className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{points.length} 个采集月份</span>{period.timezone ? <span>{period.first_month} — {period.current_month} · {period.timezone}</span> : null}</div>
      {error ? <p role="alert" className="text-sm text-destructive">{error} <Button size="sm" variant="outline" onClick={() => void load()}>重试读取</Button></p> : null}{loading ? <p className="text-sm text-muted-foreground">正在读取投资快照…</p> : null}
      {latest && points.length === 1 ? <div className="space-y-4 rounded-xl border bg-muted/10 p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><strong>{latest.month}{latest.month === period.current_month ? ' · 未结束' : ''}</strong><span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">单月快照</span></div><span className="text-xs text-muted-foreground">满 2 个采集月份后显示趋势</span></div>
        <div className="grid grid-cols-2 gap-x-5 gap-y-4 lg:grid-cols-4">{metric('持仓市值', latest.market)}{metric('持仓成本', latest.cost)}{metric('累计盈亏', latest.gain, gainColor(latest.gain))}{metric('现金＋持仓', latest.total)}</div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"><span className="text-xs text-muted-foreground">{latest.capture.source === 'manual' ? '手动' : '自动'}采集 · {new Date(latest.captured_at).toLocaleString()}</span><Button size="sm" variant="ghost" onClick={() => setDetail(latest.capture)}>查看明细 →</Button></div><SnapshotPriceNote capture={latest.capture} account={account} currency={selectedCurrency} />
      </div> : points.length > 1 ? <><InvestmentTrendChart points={chartPoints} currency={selectedCurrency} />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[...points].reverse().map(p => <button key={p.month} className="space-y-3 rounded-xl border p-4 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={() => setDetail(p.capture)}><div className="flex items-center justify-between gap-2"><strong>{p.month}</strong><span className="text-xs text-muted-foreground">{p.month === (period.current_month || new Date().toLocaleDateString('sv-SE').slice(0, 7)) ? '未结束' : '查看明细 →'}</span></div><div className="grid grid-cols-2 gap-3">{metric('持仓市值', p.market)}{metric('持仓成本', p.cost)}{metric('累计盈亏', p.gain, gainColor(p.gain))}{metric('现金＋持仓', p.total)}</div><small className="block border-t pt-2 text-muted-foreground">{p.capture.source === 'manual' ? '手动' : '自动'}采集 · {new Date(p.captured_at).toLocaleString()}</small><SnapshotPriceNote capture={p.capture} account={account} currency={selectedCurrency} /></button>)}</div></> : !loading && !error ? <p className="py-8 text-center text-sm text-muted-foreground">暂无真实快照，可先采集当前投资。</p> : null}
      {points.some(p => p.market == null || p.total == null) ? <p className="text-xs text-amber-700 dark:text-amber-400">部分数值待核对：缺少价格、现金基准或账户需核对。</p> : null}
    </CardContent>
    <Dialog open={!!detail} onOpenChange={open => { if (!open) setDetail(null) }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{detail?.month} 投资采集明细</DialogTitle><DialogDescription>{detail ? new Date(detail.captured_at).toLocaleString() : ''} · 云端时区 {detail?.timezone} · 保存的历史数据</DialogDescription></DialogHeader>{detail?.data.positions.filter(p => (account === 'all' || p.account_link_id === account) && p.currency === selectedCurrency).map(p => <div key={p.id} className="rounded-lg border p-3 text-sm"><strong>{p.name} · {p.account_name}</strong><p>数量 {p.quantity} · 成本 {amount(p.holding_cost, p.currency)}</p><p>参考价 {p.current_price ?? '未录入'} · 价格日期 {p.price_date || '未录入'}</p><p>市值 {amount(p.market_value, p.currency)} · 累计盈亏 {amount(p.total_gain, p.currency)}</p></div>)}</DialogContent></Dialog>
  </Card>
}

function SnapshotPriceNote({ capture, account, currency }: { capture: InvestmentCapture; account: string; currency: string }) {
  const quality = investmentPriceCoverage(capture, account, currency)
  return <small className="block text-muted-foreground">参考价日期 {quality.oldest ? quality.oldest === quality.latest ? quality.oldest : `${quality.oldest} 至 ${quality.latest}` : '未录入'}{quality.earlier ? ` · ${quality.earlier} 个持仓使用早于采集日的价格` : ''}{quality.missing ? ` · ${quality.missing} 个持仓缺价` : ''}</small>
}
