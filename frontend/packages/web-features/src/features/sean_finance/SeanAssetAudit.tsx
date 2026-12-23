import { financeRequestId } from './financeRequestId'
import { useEffect, useRef, useState } from 'react'
import { fetchSeanAssetCaptures, fetchSeanAssetTrace, saveSeanAssetCapture, type SeanAssetCapture, type SeanAssetTrace } from '@beecount/api-client'
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@beecount/ui'
import { financeMoney as money } from './format'
import { ReportHelp } from '../../lib/ReportHelp'

export function SeanAssetAudit({ token, month, onClose }: { token: string; month: string | null; onClose: () => void }) {
  const [trace, setTrace] = useState<SeanAssetTrace | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    let live = true; setTrace(null); setError(false); setLoading(Boolean(month))
    if (month) fetchSeanAssetTrace(token, month).then(row => { if (live) setTrace(row) }).catch(() => { if (live) setError(true) }).finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [token, month])
  return <Dialog open={Boolean(month)} onOpenChange={open => { if (!open) onClose() }}><DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{month} 资产变动核对</DialogTitle><DialogDescription>个人全部账户；当前账户定义和已同步交易推算，包含转账及不计入收支统计的交易。不是历史余额快照。</DialogDescription></DialogHeader>
    {loading ? <p>正在加载月度明细…</p> : null}{error ? <p role="alert" className="text-destructive">明细加载失败，请关闭后重试。</p> : null}
    {trace ? <><div className="grid grid-cols-2 gap-3 rounded-lg border p-3 text-sm sm:grid-cols-4">{[['上月末净资产', trace.opening.net_worth], ['本月账户增加', trace.increase], ['本月账户减少', trace.decrease], ['期末净资产', trace.closing.net_worth]].map(([label, value]) => <div key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-mono">{money(Number(value), trace.currency)}</p></div>)}</div>
      <p className="text-xs text-muted-foreground">期初＋增加－减少＝期末。账户互转同时计入转出减少和转入增加；本月截至 {new Date(trace.as_of).toLocaleString()}。</p>
      {trace.missing_currencies.length ? <p className="text-destructive">缺失汇率／本位币：{trace.missing_currencies.join('、')}，合计不完整。</p> : null}
      {trace.unmatched_effects ? <p className="text-destructive">{trace.unmatched_effects} 项资金变动未匹配到现有账户，未计入账户余额。</p> : null}
      <h3 className="font-semibold">逐账户核对 · 原币金额</h3><div className="space-y-2">{trace.accounts.map(a => <div key={a.id} className="rounded-lg border p-3"><p className="font-medium">{a.name} <span className="text-xs text-muted-foreground">{a.currency}</span></p><div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4"><span>期初 {money(a.opening, a.currency)}</span><span className="text-income">增加 {money(a.increase, a.currency)}</span><span className="text-expense">减少 {money(a.decrease, a.currency)}</span><span>期末 {money(a.closing, a.currency)}</span></div></div>)}</div>
      <h3 className="font-semibold">本月交易 · {trace.event_count} 笔</h3>{trace.events_truncated ? <p className="text-destructive">仅展示最早 500 笔；上方账户汇总包含本月全部交易。</p> : null}<div className="max-h-64 divide-y overflow-y-auto">{trace.events.map((tx, i) => <div key={`${tx.ledger_id}:${tx.id}:${i}`} className="flex justify-between gap-3 py-2 text-sm"><span>{tx.note}<small className="block text-muted-foreground">{new Date(tx.happened_at).toLocaleString()} · {tx.type === 'transfer' ? '转账' : tx.type === 'income' ? '收入' : '支出'}</small></span><span className={tx.type === 'income' ? 'text-income' : tx.type === 'expense' ? 'text-expense' : ''}>{money(tx.amount, tx.currency || trace.currency)}</span></div>)}</div>
    </> : null}</DialogContent></Dialog>
}

export function SeanAssetSnapshots({ token }: { token: string }) {
  const [rows, setRows] = useState<SeanAssetCapture[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState<SeanAssetCapture | null>(null)
  const alive = useRef(true)
  const requestId = useRef<string | null>(null)
  useEffect(() => { alive.current = true; setRows([]); setDetail(null); fetchSeanAssetCaptures(token).then(x => { if (alive.current) setRows(x) }).catch(() => { if (alive.current) setError('快照加载失败') }); return () => { alive.current = false } }, [token])
  const save = async () => {
    if (busy) return
    setBusy(true); setError(''); requestId.current ??= financeRequestId()
    try { const saved = await saveSeanAssetCapture(token, requestId.current); requestId.current = null; if (alive.current) setRows(previous => [saved, ...previous.filter(row => row.month !== saved.month)].sort((a, b) => b.month.localeCompare(a.month))) }
    catch { if (alive.current) setError('保存失败，可重试；同一次采集重试不会重复保存。') }
    finally { if (alive.current) setBusy(false) }
  }
  return <Card><CardHeader><div className="flex items-center justify-between gap-2"><CardTitle>月度资产快照 <ReportHelp label="资产快照说明" text="启用时采集一次；服务运行期间每天云端时区 23:55 后自动采集。记录保留当时的账户余额、汇率和采集时间，旧记录不因以后修改交易而重算。每月默认展示最后一次真实采集；缺失月份不会补造。采集时刻不一定等于月末最后一秒。" /></CardTitle><Button size="sm" disabled={busy} onClick={() => void save()}>{busy ? '采集中…' : '采集当前余额'}</Button></div><CardDescription>仅保留真实采集；历史曲线仍为推算。每月展示最后一次采集的时刻。</CardDescription></CardHeader><CardContent>{error ? <p role="alert" className="text-destructive">{error}</p> : null}{!rows.length ? <p className="text-sm text-muted-foreground">尚无快照，可先采集当前余额。过去月份不补造。</p> : rows.map(row => <button key={row.id} onClick={() => setDetail(row)} className="flex w-full items-center justify-between gap-3 border-b py-3 text-left text-sm"><span>{row.month}<small className="block text-muted-foreground">{new Date(row.captured_at).toLocaleString()} · {row.timezone}</small>{row.missing_currencies.length ? <small className="text-destructive">缺少汇率：{row.missing_currencies.join('、')}</small> : null}</span><span className="font-mono">{money(row.totals.net_worth, row.currency)}</span></button>)}</CardContent>
    <Dialog open={Boolean(detail)} onOpenChange={open => { if (!open) setDetail(null) }}><DialogContent className="max-h-[80vh] overflow-y-auto"><DialogHeader><DialogTitle>{detail?.month} 已保存快照</DialogTitle><DialogDescription>采集于 {detail ? new Date(detail.captured_at).toLocaleString() : ''}，金额不随当前交易重算。</DialogDescription></DialogHeader>{detail ? <><p>净资产 {money(detail.totals.net_worth, detail.currency)}</p>{detail.accounts.map(a => <div key={a.id} className="flex justify-between gap-2 border-b py-2 text-sm"><span>{a.name}</span><span>{money(a.balance, a.currency || 'CNY')}</span></div>)}</> : null}</DialogContent></Dialog>
  </Card>
}
