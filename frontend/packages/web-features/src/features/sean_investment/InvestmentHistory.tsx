import { useCallback, useEffect, useRef, useState } from 'react'
import { captureInvestments, fetchInvestmentCaptures, type InvestmentCapture } from '@beecount/api-client'
import { Button, Card, CardHeader, CardTitle, CardContent, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@beecount/ui'
import { ReportHelp } from '../../lib/ReportHelp'
import { InvestmentTrendChart } from './InvestmentTrendChart'
import { monthlyInvestmentInflows, readInvestmentInflows } from './inflows'
import { amount, gainColor } from './format'
import { investmentChartMonths, investmentHistory, investmentPriceCoverage } from './history'

export function InvestmentHistory({ token, account: fixedAccount }: { token: string; account?: string }) {
  const [selectedAccount, setSelectedAccount] = useState('all')
  const account = fixedAccount ?? selectedAccount
  const [rows, setRows] = useState<InvestmentCapture[]>([]), [months, setMonths] = useState(12), [currency, setCurrency] = useState('CNY')
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [detail, setDetail] = useState<InvestmentCapture | null>(null)
  const [loading, setLoading] = useState(false), [period, setPeriod] = useState({ current_month: '', first_month: '', timezone: '' })
  const [inflows, setInflows] = useState<Awaited<ReturnType<typeof readInvestmentInflows>> | null>(null)
  const [inflowError, setInflowError] = useState('')
  const generation = useRef(0), guard = useRef(false), request = useRef<string | null>(null)
  const load = useCallback(async () => {
    const id = ++generation.current; setError(''); setLoading(true); setInflows(null); setInflowError('')
    try {
      const data = await fetchInvestmentCaptures(token, months)
      if (id !== generation.current) return
      setRows(data.items); setPeriod({ current_month: data.current_month || '', first_month: data.first_month || '', timezone: data.timezone || '' })
      try {
        const flow = await readInvestmentInflows(token, data.as_of, () => id === generation.current)
        if (id === generation.current) setInflows(flow)
      } catch { if (id === generation.current) setInflowError('本金历史读取失败，未绘制净投入和新增投入曲线；可重试读取。') }
    }
    catch (e) { if (id === generation.current) { setRows([]); setError(e instanceof Error ? e.message : '投资快照读取失败') } }
    finally { if (id === generation.current) setLoading(false) }
  }, [token, months])
  useEffect(() => { setRows([]); setDetail(null); void load(); return () => { generation.current++ } }, [load])
  const accountOptions = [...new Map([...rows.flatMap(row => row.data.accounts.map(item => [item.id, item] as const)), ...(inflows?.workspace.accounts || []).map(item => [item.id, item] as const)]).values()]
  const currencies = [...new Set(accountOptions.filter(a => account === 'all' || a.id === account).map(a => a.currency))].sort()
  const selectedCurrency = currencies.includes(currency) ? currency : currencies[0] || 'CNY'
  const points = investmentHistory(rows, account, selectedCurrency)
  const calendar = investmentChartMonths(points, months, period.current_month || new Date())
  const flow = monthlyInvestmentInflows(inflows?.trades || [], inflows?.workspace.positions || [], calendar.map(p => p.month), account, selectedCurrency, period.timezone || 'Asia/Shanghai', inflows ? new Date(inflows.asOf) : new Date())
  const chartPoints = calendar.map((p, i) => ({ ...p, net: inflows && !inflows.truncated ? flow.points[i].net : null, investment: inflows && !inflows.truncated ? flow.points[i].investment : null }))
  const save = async () => {
    if (guard.current) return; guard.current = true; setBusy(true); setError('')
    const id = generation.current
    try { request.current ||= crypto.randomUUID(); await captureInvestments(token, request.current); request.current = null; if (id === generation.current) await load() }
    catch (e) { if (id === generation.current) setError(e instanceof Error ? e.message : '采集失败，请重试') }
    finally { guard.current = false; setBusy(false) }
  }
  const latest = points[points.length - 1]
  const metric = (label: string, value: number | null, color = '') => <div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-1 break-words font-mono text-lg font-semibold tabular-nums sm:text-xl ${color}`}>{amount(value, selectedCurrency)}</p></div>
  return <Card><CardHeader className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle>投资本金趋势</CardTitle><div className="flex flex-wrap items-center gap-2"><select disabled={busy} aria-label="投资趋势账户" className="h-9 max-w-full rounded-md border bg-background px-2 text-sm" value={account} onChange={e => { setSelectedAccount(e.target.value); setDetail(null) }}><option value="all">全部投资账户</option>{accountOptions.map(item => <option key={item.id} value={item.id}>{item.name} · {item.currency}</option>)}</select><select disabled={busy} aria-label="投资趋势范围" className="h-9 rounded-md border bg-background px-2 text-sm" value={months} onChange={e => setMonths(Number(e.target.value))}>{[3, 6, 12].map(n => <option key={n} value={n}>近 {n} 个月</option>)}</select><select disabled={busy} aria-label="投资趋势币种" className="h-9 rounded-md border bg-background px-2 text-sm" value={selectedCurrency} onChange={e => setCurrency(e.target.value)}>{(currencies.length ? currencies : ['CNY']).map(c => <option key={c}>{c}</option>)}</select><Button size="sm" variant="outline" disabled={busy || loading} onClick={() => void save()}>{busy ? '正在采集…' : '采集当前投资'}</Button><ReportHelp label="投资快照与趋势说明" text="净投入本金＝截至该月的累计买入及配股支出（含买入费用）－累计卖出净回款；包含展示期间之前的期初金额。卖出可使本金下降；负值表示卖出净回款已超过累计买入支出，不强行归零。当月新增投入只统计当月买入及配股支出，不减卖出。分红、红利再投、独立费用和送股拆股不计入这两条本金线；不是证券账户净入金。按云端时区分月，历史月份截至月末，本月截至查询时刻。全历史最多读一万笔，超限或分页不稳定不展示本金金额。市值单独使用真实快照，缺失月份不补造。" /></div></div></CardHeader>
    <CardContent className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{points.length} 个采集月份</span>{period.timezone ? <span>{period.first_month} — {period.current_month} · {period.timezone}</span> : null}</div>
      {error ? <p role="alert" className="text-sm text-destructive">{error} <Button size="sm" variant="outline" onClick={() => void load()}>重试读取</Button></p> : null}{loading ? <p className="text-sm text-muted-foreground">正在读取本金流水与市值快照…</p> : null}
      {inflows ? <><p className="text-xs text-muted-foreground">已读取 {inflows.trades.length} 笔截至查询时刻的全历史流水 · {period.timezone} · 更新 {new Date(inflows.asOf).toLocaleString()}。期初计入净投入，本月未结束。</p>{inflows.truncated ? <p className="text-sm text-destructive">全历史流水超过 10,000 笔或读取期间发生变化，净投入与新增投入均未展示；市值快照独立展示。</p> : null}{flow.unmatched ? <p className="text-sm text-destructive">{flow.unmatched} 笔买卖记录无法匹配品种或日期，本金金额待核对。</p> : null}<div className="grid grid-cols-2 gap-4 sm:grid-cols-3">{metric('当前净投入本金', chartPoints[chartPoints.length - 1].net)}{metric('本月新增投入', chartPoints[chartPoints.length - 1].investment)}{metric('上月末净投入本金', chartPoints[chartPoints.length - 2]?.net ?? null)}</div><InvestmentTrendChart points={chartPoints} currency={selectedCurrency} /><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">{chartPoints.map(p => <div key={p.month} className="rounded-lg border p-3 text-sm"><p className="text-xs text-muted-foreground">{p.month}{p.month === period.current_month ? ' · 未结束' : ''}</p><p className="mt-2 text-xs text-muted-foreground">净投入本金</p><p className="font-medium tabular-nums">{amount(p.net, selectedCurrency)}</p><p className="mt-2 text-xs text-muted-foreground">当月新增投入</p><p className="tabular-nums">{amount(p.investment, selectedCurrency)}</p></div>)}</div></> : null}
      {inflowError ? <p role="alert" className="text-sm text-destructive">{inflowError}<Button variant="outline" size="sm" onClick={() => void load()}>重试读取</Button></p> : null}
      <details className="rounded-xl border p-4"><summary className="cursor-pointer text-sm font-medium">市值快照与明细</summary><div className="mt-4">{latest && points.length === 1 ? <div className="space-y-4 rounded-xl border bg-muted/10 p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><strong>{latest.month}{latest.month === period.current_month ? ' · 未结束' : ''}</strong><span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">单月快照</span></div><span className="text-xs text-muted-foreground">历史市值仅在真实采集月份展示</span></div>
        <div className="grid grid-cols-2 gap-x-5 gap-y-4 lg:grid-cols-4">{metric('持仓市值', latest.market)}{metric('持仓成本', latest.cost)}{metric('累计盈亏', latest.gain, gainColor(latest.gain))}{metric('现金＋持仓', latest.total)}{metric('本月新增投入', chartPoints[chartPoints.length - 1].investment)}</div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"><span className="text-xs text-muted-foreground">{latest.capture.source === 'manual' ? '手动' : '自动'}采集 · {new Date(latest.captured_at).toLocaleString()}</span><Button size="sm" variant="ghost" onClick={() => setDetail(latest.capture)}>查看明细 →</Button></div><SnapshotPriceNote capture={latest.capture} account={account} currency={selectedCurrency} />
      </div> : points.length > 1 ? <>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[...points].reverse().map(p => <button key={p.month} className="space-y-3 rounded-xl border p-4 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={() => setDetail(p.capture)}><div className="flex items-center justify-between gap-2"><strong>{p.month}</strong><span className="text-xs text-muted-foreground">{p.month === (period.current_month || new Date().toLocaleDateString('sv-SE').slice(0, 7)) ? '未结束' : '查看明细 →'}</span></div><div className="grid grid-cols-2 gap-3">{metric('持仓市值', p.market)}{metric('持仓成本', p.cost)}{metric('累计盈亏', p.gain, gainColor(p.gain))}{metric('现金＋持仓', p.total)}{metric('当月新增投入', chartPoints.find(row => row.month === p.month)?.investment ?? null)}</div><small className="block border-t pt-2 text-muted-foreground">{p.capture.source === 'manual' ? '手动' : '自动'}采集 · {new Date(p.captured_at).toLocaleString()}</small><SnapshotPriceNote capture={p.capture} account={account} currency={selectedCurrency} /></button>)}</div></> : !loading && !error ? <p className="py-8 text-center text-sm text-muted-foreground">暂无真实市值快照，可先采集当前投资；已登记投入仍按流水展示。</p> : null}
      </div></details>
      {points.some(p => p.market == null || p.total == null) ? <p className="text-xs text-amber-700 dark:text-amber-400">部分市值快照数值待核对：缺少价格、现金基准或账户需核对；完整流水的净投入本金独立计算。</p> : null}
    </CardContent>
    <Dialog open={!!detail} onOpenChange={open => { if (!open) setDetail(null) }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{detail?.month} 投资采集明细</DialogTitle><DialogDescription>{detail ? new Date(detail.captured_at).toLocaleString() : ''} · 云端时区 {detail?.timezone} · 保存的历史数据</DialogDescription></DialogHeader>{detail?.data.positions.filter(p => (account === 'all' || p.account_link_id === account) && p.currency === selectedCurrency).map(p => <div key={p.id} className="rounded-lg border p-3 text-sm"><strong>{p.name} · {p.account_name}</strong><p>数量 {p.quantity} · 成本 {amount(p.holding_cost, p.currency)}</p><p>参考价 {p.current_price ?? '未录入'} · 价格日期 {p.price_date || '未录入'}</p><p>市值 {amount(p.market_value, p.currency)} · 累计盈亏 {amount(p.total_gain, p.currency)}</p></div>)}</DialogContent></Dialog>
  </Card>
}

function SnapshotPriceNote({ capture, account, currency }: { capture: InvestmentCapture; account: string; currency: string }) {
  const quality = investmentPriceCoverage(capture, account, currency)
  return <small className="block text-muted-foreground">参考价日期 {quality.oldest ? quality.oldest === quality.latest ? quality.oldest : `${quality.oldest} 至 ${quality.latest}` : '未录入'}{quality.earlier ? ` · ${quality.earlier} 个持仓使用早于采集日的价格` : ''}{quality.missing ? ` · ${quality.missing} 个持仓缺价` : ''}</small>
}
