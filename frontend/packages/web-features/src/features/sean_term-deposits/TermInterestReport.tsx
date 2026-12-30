import { RecordIcon } from '../sean_shared/RecordIcon'
import { useSeanRefresh } from '../../lib/useSeanRefresh'
import { DashboardHelp } from '../sean_dashboard/Help'
import { useEffect, useMemo, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { fetchSeanTermInterest, type SeanTermInterest } from '@beecount/api-client'
import { Button, Card, CardContent, CardHeader, CardTitle, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@beecount/ui'
import { financeMoney as money } from '../sean_finance/format'
import { bankAccountLabel } from './bankAccountLabel'
import { InterestBreakdown } from './InterestBreakdown'
import { interestView } from './interestView'

type Props = { token: string; refresh: string; bank: string; labelId: string }
type Entry = SeanTermInterest
type Detail = { title: string; items: Entry[] }

export function TermInterestReport({ token, refresh, bank, labelId }: Props) {
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [retry, setRetry] = useState(0)
  const request = useMemo(() => ({ token }), [token, refresh, retry])
  const [result, setResult] = useState<{ request: typeof request; data?: Awaited<ReturnType<typeof fetchSeanTermInterest>>; error?: string }>()
  useSeanRefresh(() => setRetry(value => value + 1))
  useEffect(() => {
    let live = true
    fetchSeanTermInterest(request.token).then(data => {
      if (live) setResult({ request, data })
    }).catch(e => {
      if (live) setResult({ request, error: (e instanceof Error && e.message) || '利息统计读取失败' })
    })
    return () => { live = false }
  }, [request])
  const current = result?.request === request ? result : undefined
  const data = current?.data
  const years = useMemo(() => [...new Set([year, String(new Date().getFullYear()),
    ...(data?.items.flatMap(r => r.date ? [r.date.slice(0, 4)] : []) ?? [])])].filter(y => y !== 'all').sort().reverse(), [data, year])
  const view = useMemo(() => interestView(data?.items ?? [], year, bank, labelId), [data, year, bank, labelId])
  const [opened, open] = useState<(Detail & { view: typeof view }) | null>(null)
  const detail = opened?.view === view ? opened : null
  const show = (title: string, items: Entry[]) => open({ title, items, view })
  const statusName = (status: string) => status === 'matched' ? '关联收入已核对' : status === 'manual' ? '手动确认到账（未关联核验）' : '关联收入需核对，未计入可靠合计'
  return <Card>
    <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <CardTitle>实际利息收入统计 <DashboardHelp title="实际利息统计口径"
          text={"按实际到账日期统计本系统处理的存单，跟随银行和标签筛选。累计到账包含关联收入已核对和手动确认两类，续存利息只计一次。不包含未登记的银行利息。" + (data ? `更新于 ${new Date(data.as_of).toLocaleString()}。` : "")} /></CardTitle>
      </div>
      <select aria-label="利息到账年份" className="rounded-md border bg-background p-2 text-sm" value={year} onChange={e => setYear(e.target.value)}>
        <option value="all">全部年份</option>{years.map(y => <option key={y} value={y}>{y} 年</option>)}
      </select>
    </CardHeader>
    <CardContent className="space-y-5">
      {!current && <p role="status" className="text-sm text-muted-foreground">正在读取利息记录…</p>}
      {current?.error && <p role="alert" className="text-sm text-destructive">{current.error} <Button variant="outline" size="sm" onClick={() => setRetry(r => r + 1)}>重试</Button></p>}
      {data && !view.groups.length && <p className="text-sm text-muted-foreground">所选期间暂无已确认的到账利息。</p>}
      {view.groups.map(group => <InterestBreakdown key={group.currency} group={group} year={year} show={show} />)}
      {view.review.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
        <span>{view.review.length} 笔关联收入需核对，未计入到账合计。</span>
        <button className="font-medium hover:underline" onClick={() => show('待核对记录', view.review)}>查看记录 →</button>
      </div>}
      {view.undated.length > 0 && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
        <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 flex-1">{view.undated.length} 笔历史记录缺少到账日期，未计入统计。</span>
        <button className="font-medium hover:underline" onClick={() => show('缺少到账日期的记录', view.undated)}>查看记录 →</button>
      </div>}
    </CardContent>
    <Dialog open={!!detail} onOpenChange={active => { if (!active) open(null) }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{detail?.title}</DialogTitle>
          <DialogDescription>共 {detail?.items.length} 笔。关联收入被修改或删除时保留处理历史，不自动补记收入。</DialogDescription>
        </DialogHeader>
        {detail?.items.map(r => <div key={r.id} className="space-y-1 rounded-lg border p-3 text-sm">
          <strong><RecordIcon kind="term" account={{ name: r.account_name, bank_name: r.bank_name, account_type: "bank_card" }} />{r.title} · {money(r.amount, r.currency)}</strong>
          <p>{r.date || '到账日期未知'} · {bankAccountLabel(r)} · {r.label_name || '未分类'}</p>
          <p>{statusName(r.status)}</p>
          {r.reasons.length > 0 && <p className="text-destructive">{r.reasons.join('；')}</p>}
          {r.transaction_id && <p className="break-all text-xs text-muted-foreground">关联交易 {r.transaction_id}</p>}
        </div>)}
      </DialogContent>
    </Dialog>
  </Card>
}
