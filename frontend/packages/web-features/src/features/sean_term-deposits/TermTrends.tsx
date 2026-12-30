import { RecordIcon } from '../sean_shared/RecordIcon'
import { clearReportReads } from '@beecount/api-client'
import { useSeanRefresh } from '../../lib/useSeanRefresh'
import { DashboardHelp } from '../sean_dashboard/Help'
import { TrendDetailTable } from '../sean_finance/TrendDetailTable'
import { useEffect, useState } from 'react'
import { fetchSeanTermDeposits, fetchSeanTermEvents, type SeanTermData, type SeanTermEvent } from '@beecount/api-client'
import { Button, Card, CardContent, CardHeader, CardTitle, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@beecount/ui'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ReportHelp } from '../../lib/ReportHelp'
import { financeMoney as money } from '../sean_finance/format'
import { localDate, principalTrend } from './trends'

type Data = { terms: SeanTermData; history: Record<string, SeanTermEvent[]> }
const help = '按当前有效资料重建：起息日起计入，支取按登记的利息到账日期结束，续存按下一期起息日衔接，同日不重复计算本金。旧记录无结算日期时使用系统操作日期并提示；结束日期未知的月份留空断开。撤销登记排除，到期未处理仍计入。修改资料会重算历史，不是银行历史余额快照。不含利息或未登记存单，不同币种分别展示。当月新增投入按起息月份统计新登记本金；续存只计额外追加，不含原本金滚存与利息转存。它表示新配置到定期的金额，不等于银行卡外部入金。'
const axisAmount = (value: number) => Math.abs(value) >= 10000 ? `${Number((value / 10000).toFixed(1))}万` : String(value)

export function TermTrends({ token }: { token: string }) {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(''), [retry, setRetry] = useState(0)
  const [preview, setPreview] = useState<SeanTermData | null>(null)
  const [bank, setBank] = useState('all'), [currency, setCurrency] = useState('CNY'), [detail, setDetail] = useState<string | null>(null)
  useSeanRefresh(() => setRetry(value => value + 1))
  useEffect(() => {
    let live = true
    setPreview(null); setData(null); setError(''); setDetail(null)
    const load = async () => {
      const terms = await fetchSeanTermDeposits(token)
      if (!live) return
      setPreview(terms)
      const ended = terms.items.filter(row => !['active', 'cancelled'].includes(row.status))
      const history: Record<string, SeanTermEvent[]> = {}
      let index = 0, failed = false
      await Promise.all(Array.from({ length: Math.min(4, ended.length) }, async () => {
        while (live && !failed && index < ended.length) {
          const row = ended[index++]
          try { history[row.id] = await fetchSeanTermEvents(token, row.id) }
          catch (error) { failed = true; throw error }
        }
      }))
      if (live) setData({ terms, history })
    }
    void load().catch(() => { if (live) setError('趋势资料读取失败，请重试；未使用不完整资料绘制曲线。') })
    return () => { live = false }
  }, [token, retry])
  const source = data?.terms ?? preview
  const terms = source?.items.filter(row => bank === 'all' || row.bank_name === bank) || []
  const currencies = [...new Set(terms.filter(row => row.status !== 'cancelled').map(row => row.currency))].sort()
  const selectedCurrency = currencies.includes(currency) ? currency : currencies[0] || 'CNY'
  const today = localDate(source ? new Date(source.as_of) : new Date())
  const { points, fallback, unknown, unknownInvestment } = principalTrend(data ? terms : [], data?.history || {}, today, selectedCurrency)
  const selected = points.find(point => point.month === detail)
  const banks = [...new Set(source?.items.map(row => row.bank_name) || [])].sort()
  const metric = (name: string, value: number | null) => <div><p className="text-xs text-muted-foreground">{name}</p><p className="mt-1 break-words text-xl font-semibold tabular-nums">{value == null ? '待核对' : money(value, selectedCurrency)}</p></div>
  return <div className="mx-auto max-w-[1440px] space-y-2 md:space-y-5">
    <div className="flex flex-wrap items-center gap-2 md:items-start md:justify-between md:gap-3 [&>h1]:mr-auto md:[&>h1]:mr-0"><div><h1 className="text-lg font-bold md:text-2xl">定期趋势{data && <DashboardHelp title="定期数据" text={`已登记 ${terms.length} 张存单。更新于 ${new Date(data.terms.as_of).toLocaleString()}，按浏览器本地月份统计。历史本金按当前存单资料与登记结算日期重建；本月截至目前，已到期未处理仍计入，不代表银行历史余额。`}/>}</h1><p className="mt-0.5 text-xs text-muted-foreground md:mt-1 md:text-sm">近 12 个月 · {points[0].month} 至 {today}</p></div><Button className="ml-auto max-md:h-9 max-md:px-2 max-md:text-xs" variant="outline" onClick={() => { clearReportReads('/sean-finance/term-deposits'); setRetry(value => value + 1) }}>刷新资料</Button></div>
    <div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm">银行<select aria-label="趋势银行" className="h-9 max-w-[42vw] md:max-w-full rounded-md border bg-background px-2" value={bank} onChange={event => { setBank(event.target.value); setDetail(null) }}><option value="all">全部银行</option>{banks.map(name => <option key={name}>{name}</option>)}</select></label><label className="flex items-center gap-2 text-sm">币种<select aria-label="趋势币种" className="h-9 rounded-md border bg-background px-2" value={selectedCurrency} onChange={event => { setCurrency(event.target.value); setDetail(null) }}>{(currencies.length ? currencies : ['CNY']).map(code => <option key={code}>{code}</option>)}</select></label></div>
    {error ? <p role="alert" className="text-destructive">{error}</p> : !data ? <p role="status" className="text-sm text-muted-foreground">{preview ? '已读取 ' + terms.length + ' 张存单，正在核对结算历史…' : '正在读取存单…'}</p> : <>
      {fallback || unknown || unknownInvestment ? <p role="status" className="text-sm text-amber-700 dark:text-amber-400">{fallback ? `${fallback} 张旧存单缺少结算日期，使用系统操作日期重建。` : ''}{unknown ? `${unknown} 张已结束存单缺少结束日期，受影响月份留空断开。` : ''}{unknownInvestment ? `${unknownInvestment} 张续存记录缺少追加金额，对应月份投入留空。` : ''}</p> : null}
      <Card><CardHeader><div className="flex items-center justify-between gap-2"><CardTitle>月末定期本金 · {selectedCurrency}</CardTitle><ReportHelp label="定期趋势计算说明" text={help} /></div></CardHeader><CardContent className="space-y-5">
        <div className="grid grid-cols-2 gap-4 text-sm">{metric('当前登记本金', points[11].value)}{metric('上月末本金', points[10].value)}{metric('本月新增投入', points[11].investment)}</div>
        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground"><span>━━ 定期本金</span><span className="text-cyan-700 dark:text-cyan-400">┄┄ 当月新增投入</span></div>
        <div role="img" aria-label="近十二个月定期本金与当月新增投入曲线，本月截至目前" className="h-64 w-full sm:h-80"><ResponsiveContainer width="100%" height="100%"><LineChart accessibilityLayer data={points} margin={{ top: 12, right: 12, bottom: 4, left: 0 }}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.5} strokeDasharray="3 6" />
          <XAxis dataKey="month" tickFormatter={value => String(value).slice(2).replace('-', '/')} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} minTickGap={26} tickLine={false} axisLine={false} />
          <YAxis width={60} tickFormatter={axisAmount} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
          <Tooltip formatter={((value: number, name: string) => [money(value, selectedCurrency), name]) as never} contentStyle={{ borderRadius: 10, border: '1px solid hsl(var(--border))', backgroundColor: 'hsl(var(--popover))', color: 'hsl(var(--popover-foreground))' }} />
          <Line name="定期本金" dataKey="value" type="linear" stroke="hsl(var(--primary))" strokeWidth={2.5} connectNulls={false} isAnimationActive={false} dot={{ r: 3, fill: 'hsl(var(--card))' }} />
        <Line name="当月新增投入" dataKey="investment" type="linear" stroke="#06b6d4" strokeDasharray="5 4" strokeWidth={2.5} connectNulls={false} isAnimationActive={false} dot={{ r: 3 }} />
        </LineChart></ResponsiveContainer></div>
        <h2 className="border-t pt-4 font-semibold">月度明细 · {selectedCurrency}</h2>
        <div className="hidden overflow-x-auto rounded-xl border sm:block">
          <table className="w-full text-right text-sm tabular-nums">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr><th className="p-3 text-left">月份</th><th className="p-3">定期本金</th><th className="p-3">当月新增投入</th><th className="p-3">存单数</th><th className="p-3">明细</th></tr>
            </thead>
            <tbody>{[...points].reverse().map(point => <tr key={point.month} className="border-t hover:bg-muted/25">
              <td className="p-3 text-left font-medium"><RecordIcon kind="month" />{point.month}{point.current && <span className="ml-2 text-xs text-muted-foreground">未结束</span>}</td>
              <td className="p-3 font-semibold">{point.value == null ? '待核对' : money(point.value, selectedCurrency)}</td>
              <td className="p-3">{point.investment == null ? '待核对' : money(point.investment, selectedCurrency)}</td>
              <td className="p-3">{point.items.length}</td>
              <td className="p-3"><button type="button" className="underline underline-offset-4" onClick={() => setDetail(point.month)}>查看明细</button></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:hidden">{[...points].reverse().map(point => <button key={point.month} type="button" onClick={() => setDetail(point.month)} className="min-w-0 break-words rounded-lg border p-3 text-left text-sm hover:bg-muted/40"><span className="block text-xs text-muted-foreground"><RecordIcon kind="month" />{point.month}{point.current ? ' · 未结束' : ''}</span><span className="mt-1 block font-medium tabular-nums">{point.value == null ? '待核对' : money(point.value, selectedCurrency)}</span><span className="mt-1 block text-xs text-cyan-700 dark:text-cyan-400">投入 {point.investment == null ? '待核对' : money(point.investment, selectedCurrency)}</span><span className="mt-1 block text-xs text-muted-foreground">{point.items.length} 张存单</span></button>)}</div>
      </CardContent></Card>
    </>}
    <Dialog open={Boolean(selected)} onOpenChange={open => { if (!open) setDetail(null) }}><DialogContent className="max-h-[85vh] w-[94vw] overflow-y-auto sm:max-w-5xl"><DialogHeader><DialogTitle>{detail} · 定期本金</DialogTitle><DialogDescription>按本月统计日仍占用的本金列示；未知结束日期时不能确认本月合计。</DialogDescription></DialogHeader><p className="font-semibold">合计 {selected?.value == null ? '待核对' : money(selected.value, selectedCurrency)}</p>
      {selected && <>
        <TrendDetailTable title="定期本金明细" columns={['存单', '银行', '起息日', '本金']}
          rows={selected.items.map(row => ({ id: row.id, cells: [row.title, row.bank_name, row.start_date, money(row.principal, row.currency)] }))} />
        {!selected.items.length && <p className="text-sm text-muted-foreground">本月没有符合条件的已登记存单。</p>}
        <p className="border-t pt-3 font-semibold">当月新增投入 {selected.investment == null ? '待核对' : money(selected.investment, selectedCurrency)}</p>
        <TrendDetailTable title="当月新增投入明细" columns={['存单', '投入类型', '新增投入']}
          rows={selected.investments.map(item => ({ id: item.row.id, cells: [item.row.title, item.renewal ? '续存追加' : '新存入', item.amount == null ? '待核对' : money(item.amount, selectedCurrency)] }))} />
      </>}
    </DialogContent></Dialog>
  </div>
}
