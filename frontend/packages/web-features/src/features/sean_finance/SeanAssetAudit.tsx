import { fetchSheetComparison, sheetSource, type SheetComparison } from '../sean_balance-sheets/history'
import { SheetAccounts } from '../sean_balance-sheets/SheetAccounts'
import { RecordIcon } from '../sean_shared/RecordIcon'
import { financeRequestId } from './financeRequestId'
import { useEffect, useRef, useState } from 'react'
import { fetchSeanAssetCaptures, fetchSeanAssetTrace, saveSeanAssetCapture, type SeanAssetCapture, type SeanAssetTrace } from '@beecount/api-client'
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@beecount/ui'
import { financeMoney as money } from './format'
import { ReportHelp } from '../../lib/ReportHelp'

export function SeanAssetAudit({ token, month, onClose }: { token: string; month: string | null; onClose: () => void }) {
  const [pair, setPair] = useState<SheetComparison | null>(null)
  const [trace, setTrace] = useState<SeanAssetTrace | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    let live = true
    setPair(null)
    setTrace(null)
    setError(false)
    setLoading(Boolean(month))
    if (month) {
      fetchSheetComparison(token, month).then(data => {
        if (live) setPair(data)
      }).catch(() => { if (live) setError(true) }).finally(() => { if (live) setLoading(false) })
      fetchSeanAssetTrace(token, month).then(data => {
        if (live) setTrace(data)
      }).catch(() => { if (live) setError(true) })
    }
    return () => { live = false }
  }, [token, month])
  const closing = pair?.closing
  const opening = pair?.opening
  return <Dialog open={Boolean(month)} onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent className="max-h-[85dvh] max-w-3xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{month} 资产变动核对</DialogTitle>
        <DialogDescription>上月末取月报，已结束月份取保存的期末余额，本月取实时账户余额。</DialogDescription>
      </DialogHeader>
      {loading && <p>正在加载月度明细…</p>}
      {error && <p role="alert" className="text-destructive">部分明细加载失败，请关闭后重试。</p>}
      {pair && <>
        <div className="grid grid-cols-2 gap-2 text-sm">
          {[opening, closing].map((row, i) => <div key={i} className="min-w-0 rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">{i ? '期末' : '上月末'} · {sheetSource(row)}</p>
            <strong className="break-all">{row?.values ? money(row.values.net, row.currency) : '—'}</strong>
          </div>)}
        </div>
        <p className="text-sm">{pair.change != null && closing ? '净资产变化 ' + money(pair.change, closing.currency)
          : '相邻月份缺少有效数据或币种不同，无法计算变化。'}</p>
        {pair.stale && <p className="text-sm text-amber-600">历史流水已变化，当前仍显示已保存的月报。</p>}
        <a className="text-sm underline" href={'/app/sean-balance-sheets?month=' + month}>查看或补齐月度资产负债表</a>
        {closing && <SheetAccounts row={closing} before={opening} />}
      </>}
      {trace && <>
      <p className="text-xs text-muted-foreground">以下是本人有效账本的最新流水记录，包含转账。补录、汇率和账户范围变化可能导致流水与月报差额不同。</p>
      <details className="rounded-lg border p-3 text-sm">
        <summary className="cursor-pointer">逐账户流水增减 · 原币</summary>
        {trace.unmatched_effects > 0 && <p>{trace.unmatched_effects} 项变动无法匹配账户。</p>}
        {trace.accounts.map(a => <div key={a.id} className="mt-2 break-all border-t pt-2">
          <RecordIcon kind="account" account={{ name: a.name }} />{a.name}
          <div className="flex flex-wrap justify-between gap-2 text-xs">
            <span>增加 {money(a.increase, a.currency)}</span><span>减少 {money(a.decrease, a.currency)}</span>
          </div>
        </div>)}
      </details>
      <h3 className="font-semibold">当月交易 · {trace.event_count} 笔</h3>{trace.events_truncated ? <p className="text-destructive">仅展示最早 500 笔。</p> : null}<div className="max-h-64 divide-y overflow-y-auto">{trace.events.map((tx, i) => <div key={`${tx.ledger_id}:${tx.id}:${i}`} className="flex justify-between gap-3 py-2 text-sm"><span><RecordIcon kind={tx.type} />{tx.note}<small className="block text-muted-foreground">{new Date(tx.happened_at).toLocaleString()} · {tx.type === 'transfer' ? '转账' : tx.type === 'income' ? '收入' : '支出'}</small></span><span className={tx.type === 'income' ? 'text-income' : tx.type === 'expense' ? 'text-expense' : ''}>{money(tx.amount, tx.currency || trace.currency)}</span></div>)}</div>
    </>}</DialogContent></Dialog>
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
  return <Card><CardHeader><div className="flex items-center justify-between gap-2"><CardTitle>月度资产快照 <ReportHelp label="资产快照说明" text="启用时采集一次；服务运行期间每天云端时区 23:55 后自动采集。记录保留当时的账户余额、汇率和采集时间，旧记录不因以后修改交易而重算。每月默认展示最后一次真实采集；缺失月份不会补造。采集时刻不一定等于月末最后一秒。" /></CardTitle><Button size="sm" disabled={busy} onClick={() => void save()}>{busy ? '采集中…' : '采集当前余额'}</Button></div><CardDescription>仅保留真实采集；历史曲线使用月报。每月展示最后一次采集的时刻。</CardDescription></CardHeader><CardContent>{error ? <p role="alert" className="text-destructive">{error}</p> : null}{!rows.length ? <p className="text-sm text-muted-foreground">尚无快照，可先采集当前余额。过去月份不补造。</p> : rows.map(row => <button key={row.id} onClick={() => setDetail(row)} className="flex w-full items-center justify-between gap-3 border-b py-3 text-left text-sm"><span><RecordIcon kind="month" />{row.month}<small className="block text-muted-foreground">{new Date(row.captured_at).toLocaleString()} · {row.timezone}</small>{row.missing_currencies.length ? <small className="text-destructive">缺少汇率：{row.missing_currencies.join('、')}</small> : null}</span><span className="font-mono">{money(row.totals.net_worth, row.currency)}</span></button>)}</CardContent>
    <Dialog open={Boolean(detail)} onOpenChange={open => { if (!open) setDetail(null) }}><DialogContent className="max-h-[80vh] overflow-y-auto"><DialogHeader><DialogTitle>{detail?.month} 已保存快照</DialogTitle><DialogDescription>采集于 {detail ? new Date(detail.captured_at).toLocaleString() : ''}，金额不随当前交易重算。</DialogDescription></DialogHeader>{detail ? <><p>净资产 {money(detail.totals.net_worth, detail.currency)}</p>{detail.accounts.map(a => <div key={a.id} className="flex justify-between gap-2 border-b py-2 text-sm"><span><RecordIcon kind="account" account={{ name: a.name }} />{a.name}</span><span>{money(a.balance, a.currency || 'CNY')}</span></div>)}</> : null}</DialogContent></Dialog>
  </Card>
}
