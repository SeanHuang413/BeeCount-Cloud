import { RecordIcon } from '../sean_shared/RecordIcon'
import { clearReportReads } from '@beecount/api-client'
import { useSeanRefresh } from '../../lib/useSeanRefresh'
import { DashboardHelp } from '../sean_dashboard/Help'
import { financeRequestId } from '../sean_finance/financeRequestId'
import { TrendDetailTable } from '../sean_finance/TrendDetailTable'
import { useCallback, useEffect, useRef, useState } from 'react'
import { captureInvestments, fetchInvestmentCaptures, type InvestmentCapture } from '@beecount/api-client'
import { Button, Card, CardHeader, CardTitle, CardContent, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@beecount/ui'
import { ReportHelp } from '../../lib/ReportHelp'
import { InvestmentTrendChart } from './InvestmentTrendChart'
import { monthlyInvestmentInflows, readInvestmentInflows } from './inflows'
import { amount, gainColor } from './format'
import { investmentChartMonths, investmentHistory, investmentPriceCoverage } from './history'

export function InvestmentHistory({ token, account: fixedAccount, readFlows = readInvestmentInflows }: { token: string; account?: string; readFlows?: typeof readInvestmentInflows }) {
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
        const flow = await readFlows(token, data.as_of, () => id === generation.current)
        if (id === generation.current) setInflows(flow)
      } catch { if (id === generation.current) setInflowError('本金历史读取失败，未绘制净投入和新增投入曲线；可重试读取。') }
    }
    catch (e) { if (id === generation.current) { setRows([]); setError(e instanceof Error ? e.message : '投资快照读取失败') } }
    finally { if (id === generation.current) setLoading(false) }
  }, [token, months, readFlows])
  useSeanRefresh(() => { void load() }, busy)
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
    try { request.current ||= financeRequestId(); await captureInvestments(token, request.current); request.current = null; if (id === generation.current) await load() }
    catch (e) { if (id === generation.current) setError(e instanceof Error ? e.message : '采集失败，请重试') }
    finally { guard.current = false; setBusy(false) }
  }
  const detailPositions = detail?.data.positions.filter(p => (account === 'all' || p.account_link_id === account) && p.currency === selectedCurrency) ?? []
  const monthly = [...chartPoints].reverse()
  const snapshots = new Map(points.map(item => [item.month, item]))
  const priceWarnings = points.filter(point => {
    const coverage = investmentPriceCoverage(point.capture, account, selectedCurrency)
    return coverage.earlier || coverage.missing
  })
  const metric = (label: string, value: number | null, color = '') => <div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-1 break-words text-base font-semibold tabular-nums md:text-2xl ${color}`}>{amount(value, selectedCurrency)}</p></div>
  return <Card><CardHeader className="p-4 md:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle className="text-base">本金与市值<DashboardHelp title="投资数据" text={`${period.first_month} 至 ${period.current_month} ${period.timezone || ''}，${points.length} 个月有快照。` + (inflows ? `全历史流水 ${inflows.trades.length} 笔，更新于 ${new Date(inflows.asOf).toLocaleString()}。` : '')}/></CardTitle><div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto"><select disabled={busy} aria-label="投资趋势账户" className="h-9 w-full min-w-0 md:w-auto md:max-w-xs rounded-md border bg-background px-2 text-sm" value={account} onChange={e => { setSelectedAccount(e.target.value); setDetail(null) }}><option value="all">全部投资账户</option>{accountOptions.map(item => <option key={item.id} value={item.id}>{item.name} · {item.currency}</option>)}</select><select disabled={busy} aria-label="投资趋势范围" className="h-9 rounded-md border bg-background px-2 text-sm" value={months} onChange={e => setMonths(Number(e.target.value))}>{[3, 6, 12].map(n => <option key={n} value={n}>近 {n} 个月</option>)}</select><select disabled={busy} aria-label="投资趋势币种" className="h-9 rounded-md border bg-background px-2 text-sm" value={selectedCurrency} onChange={e => setCurrency(e.target.value)}>{(currencies.length ? currencies : ['CNY']).map(c => <option key={c}>{c}</option>)}</select><Button size="sm" disabled={busy || loading} onClick={() => void save()}>{busy ? '正在采集…' : '采集当前投资'}</Button><ReportHelp label="投资快照与趋势说明" text="净投入本金＝截至该月的累计买入及配股支出（含买入费用）－累计卖出净回款；包含展示期间之前的期初金额。卖出可使本金下降；负值表示卖出净回款已超过累计买入支出，不强行归零。当月新增投入只统计当月买入及配股支出，不减卖出。分红、红利再投、独立费用和送股拆股不计入这两条本金线；不是证券账户净入金。按云端时区分月，历史月份截至月末，本月截至查询时刻。全历史最多读一万笔，超限或分页不稳定不展示本金金额。市值单独使用真实快照，缺失月份不补造。" /></div></div></CardHeader>
    <CardContent className="space-y-4 px-4 pb-4 md:px-5 md:pb-5">
      {error ? <p role="alert" className="text-sm text-destructive">{error} <Button size="sm" variant="outline" onClick={() => { clearReportReads('/sean-investments'); void load() }}>重试读取</Button></p> : null}{loading ? <p className="text-sm text-muted-foreground">正在读取本金流水与市值快照…</p> : null}
      {inflows ? <>{inflows.truncated ? <p className="text-sm text-destructive">全历史流水超过 10,000 笔或读取期间发生变化，净投入与新增投入均未展示；市值快照独立展示。</p> : null}{flow.unmatched ? <p className="text-sm text-destructive">{flow.unmatched} 笔买卖记录无法匹配品种或日期，本金金额待核对。</p> : null}<div className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/20 p-4 md:grid-cols-3 md:divide-x [&>div:first-child]:col-span-2 md:[&>div:first-child]:col-span-1 md:[&>div+div]:pl-5">{metric('当前净投入本金', monthly[0].net)}{metric('本月新增投入', monthly[0].investment)}{metric('上月末净投入本金', monthly[1]?.net ?? null)}</div><InvestmentTrendChart points={chartPoints} currency={selectedCurrency} />
        </> : null}
      {inflowError ? <p role="alert" className="text-sm text-destructive">{inflowError}<Button variant="outline" size="sm" onClick={() => { clearReportReads('/sean-investments'); void load() }}>重试读取</Button></p> : null}
      {(inflows || points.length > 0) && <>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          <h2 className="font-semibold">月度明细 · {selectedCurrency}</h2>
          <span className="text-xs text-muted-foreground">净投入含期初 · 市值仅展示采集快照</span>
        </div>
        {priceWarnings.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">
          {priceWarnings.map(p => p.month).join('、')} 存在缺价或早于采集日的参考价，可查看快照明细。
        </p>}
        {points.length === 0 && <p className="text-xs text-muted-foreground">暂无市值快照，可使用「采集当前投资」保存本月数据。</p>}
        <div className="hidden overflow-x-auto rounded-xl border sm:block">
          <table className="w-full text-right text-xs tabular-nums lg:text-sm [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
            <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
              <th className="px-2 py-3 lg:px-3 text-left">月份</th><th className="px-2 py-3 lg:px-3">净投入本金</th><th className="px-2 py-3 lg:px-3">当月新增投入</th>
              {points.length > 0 && <><th className="px-2 py-3 lg:px-3">持仓市值</th><th className="px-2 py-3 lg:px-3 hidden lg:table-cell">持仓成本</th><th className="px-2 py-3 lg:px-3">累计盈亏</th><th className="px-2 py-3 lg:px-3 hidden lg:table-cell">现金＋持仓</th><th className="px-2 py-3 lg:px-3">快照</th></>}
            </tr></thead>
            <tbody>{monthly.map(p => {
              const snapshot = snapshots.get(p.month)
              return <tr key={p.month} className="border-t hover:bg-muted/25">
                <td className="px-2 py-3 lg:px-3 text-left font-medium"><RecordIcon kind="month" />{p.month}{p.month === period.current_month && <span className="block text-xs lg:ml-2 lg:inline text-muted-foreground">未结束</span>}</td>
                <td className="px-2 py-3 lg:px-3 font-semibold">{amount(p.net, selectedCurrency)}</td>
                <td className="px-2 py-3 lg:px-3">{amount(p.investment, selectedCurrency)}</td>
                {points.length > 0 && (snapshot ? <>
                  <td className="px-2 py-3 lg:px-3 font-medium">{amount(p.market, selectedCurrency)}
                    <div className="mt-1 text-xs font-normal text-muted-foreground lg:hidden">成本 {amount(p.cost, selectedCurrency)}</div></td>
                  <td className="px-2 py-3 lg:px-3 hidden lg:table-cell">{amount(p.cost, selectedCurrency)}</td>
                  <td className={`px-2 py-3 lg:px-3 ${gainColor(p.gain)}`}>{amount(p.gain, selectedCurrency)}</td>
                  <td className="px-2 py-3 lg:px-3 hidden lg:table-cell">{amount(p.total, selectedCurrency)}</td>
                  <td className="px-2 py-3 lg:px-3"><button className="underline underline-offset-4" onClick={() => setDetail(snapshot.capture)}>查看明细</button>
                    <div className="mt-1 text-xs text-muted-foreground lg:hidden">现金＋持仓</div>
                    <div className="lg:hidden">{amount(p.total, selectedCurrency)}</div></td>
                </> : <>
                  <td colSpan={3} className="p-3 text-center text-xs text-muted-foreground lg:hidden">未采集</td>
                  <td colSpan={5} className="hidden p-3 text-center text-xs text-muted-foreground lg:table-cell">未采集</td>
                </>)}
              </tr>
            })}</tbody>
          </table>
        </div>
        <div className="grid gap-2 sm:hidden">
          {monthly.map(p => {
            const snapshot = snapshots.get(p.month)
            return <article key={p.month} className="rounded-xl border p-3">
              <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                <strong><RecordIcon kind="month" />{p.month}{p.month === period.current_month && ' · 未结束'}</strong>
                {snapshot ? <button className="text-xs underline underline-offset-4" onClick={() => setDetail(snapshot.capture)}>查看快照明细</button>
                  : <span className="text-xs text-muted-foreground">未采集</span>}
              </div>
              <div className="grid grid-cols-2 gap-2 md:[&_p]:text-sm">
                {metric('净投入本金', p.net)}{metric('当月新增投入', p.investment)}
                {snapshot && <>{metric('持仓市值', p.market)}{metric('累计盈亏', p.gain, gainColor(p.gain))}
                  {metric('持仓成本', p.cost)}{metric('现金＋持仓', p.total)}</>}
              </div>
            </article>
          })}
        </div>
      </>}
      {points.some(p => p.market == null || p.total == null) ? <p className="text-xs text-amber-700 dark:text-amber-400">部分市值快照数值待核对：缺少价格、现金基准或账户需核对；完整流水的净投入本金独立计算。</p> : null}
    </CardContent>
    <Dialog open={!!detail} onOpenChange={open => { if (!open) setDetail(null) }}><DialogContent className="max-h-[85vh] w-[94vw] overflow-y-auto sm:max-w-5xl"><DialogHeader><DialogTitle>{detail?.month} 投资采集明细</DialogTitle><DialogDescription>{detail ? new Date(detail.captured_at).toLocaleString() : ''} · 云端时区 {detail?.timezone} · {detail?.source === 'manual' ? '手动' : '自动'}采集</DialogDescription></DialogHeader>
      {detail && <SnapshotPriceNote capture={detail} account={account} currency={selectedCurrency} />}
      <TrendDetailTable title="投资采集明细" columns={['品种 / 账户', '数量', '参考价', '价格日期', '成本', '市值', '累计盈亏']}
        rows={detailPositions.map(p => ({
          id: p.id,
          cells: [
            <><RecordIcon kind="investment" />{p.name}<div className="text-xs text-muted-foreground"><RecordIcon kind="investment" account={{ name: p.account_name, account_type: "investment" }} />{p.account_name}</div></>,
            p.quantity, p.current_price ?? '未录入', p.price_date || '未录入',
            amount(p.holding_cost, p.currency), amount(p.market_value, p.currency),
            <span className={gainColor(p.total_gain)}>{amount(p.total_gain, p.currency)}</span>,
          ],
        }))} />
      {!detailPositions.length && <p className="text-sm text-muted-foreground">该快照在当前筛选下暂无品种。</p>}
    </DialogContent></Dialog>
  </Card>
}

function SnapshotPriceNote({ capture, account, currency }: { capture: InvestmentCapture; account: string; currency: string }) {
  const quality = investmentPriceCoverage(capture, account, currency)
  return <small className="block text-muted-foreground">参考价日期 {quality.oldest ? quality.oldest === quality.latest ? quality.oldest : `${quality.oldest} 至 ${quality.latest}` : '未录入'}{quality.earlier ? ` · ${quality.earlier} 个持仓使用早于采集日的价格` : ''}{quality.missing ? ` · ${quality.missing} 个持仓缺价` : ''}</small>
}
