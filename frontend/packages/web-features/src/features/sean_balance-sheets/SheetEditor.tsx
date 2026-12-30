import { RecordIcon } from '../sean_shared/RecordIcon'
import { useEffect, useState } from 'react'
import { ApiError, planSheets, type SheetOperation, type SheetPlan } from '@beecount/api-client'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@beecount/ui'
import { financeMoney } from '../sean_finance/format'

const titles = { fill: '一键补齐', range: '重新计算', adjust: '修正归档', restore: '恢复原始归档' }
const metrics = { assets: '总资产', debt: '总负债', net: '净资产' }

function historyError(error: unknown) {
  if (!(error instanceof ApiError)) return '无法连接月报服务，请检查网络或后端运行状态。'
  switch (error.status) {
    case 401: return '登录已过期，请重新登录。'
    case 403: return '当前账号无权修改月报。'
    case 404: case 405: return '历史月报接口未加载，请更新并重启后端后重试。'
    case 409: return '历史记录已经变化，请刷新后重新预览。'
    case 422: return '请选择有效的历史月份。'
    default: return '月报请求失败（' + error.status + '），请刷新核对后重试。'
  }
}

export function SheetEditor({ token, initial, last, close }: {
  token: string; initial: SheetOperation; last: string; close: (saved?: number) => void
}) {
  const [op, setOp] = useState(initial)
  const [plan, setPlan] = useState<SheetPlan>()
  const [busy, setBusy] = useState(initial.mode !== 'range')
  const [error, setError] = useState('')
  const range = op.mode === 'range'
  useEffect(() => {
    if (initial.mode === 'range') return
    let active = true
    planSheets(token, initial).then(next => {
      if (active) setPlan(next)
    }).catch(error => {
      if (active) setError(historyError(error))
    }).finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [token, initial])
  async function run() {
    setBusy(true)
    setError('')
    try {
      const next = await planSheets(token, { ...op, confirm: plan?.version })
      if (plan) close(next.rows.length)
      else setPlan(next)
    } catch (e) {
      setPlan(undefined)
      setError(historyError(e))
    } finally { setBusy(false) }
  }
  return <Dialog open onOpenChange={v => { if (!v && !busy) close() }}>
    <DialogContent className="max-h-[88dvh] max-w-2xl overflow-y-auto p-4 text-sm">
      <DialogHeader className="pr-6">
        <DialogTitle>{titles[op.mode]} {range ? '' : op.start}</DialogTitle>
        <DialogDescription>{op.mode === 'fill' ? '从首笔历史流水到上月，仅补齐缺失月份。'
          : range ? '只更新已有推算月份，跳过正式归档和缺失月份。历史流水变化可能影响后续余额。'
          : op.mode === 'adjust' ? '将推算结果另存为修正版，保留原始归档。' : '将删除本月修正版，重新显示原始归档。'}</DialogDescription>
      </DialogHeader>
      {range && <fieldset disabled={busy} className="flex flex-wrap items-end gap-2">
        {(['start', 'end'] as const).map(k => <label key={k}>{k === 'start' ? '开始月份' : '结束月份'}
          <input type="month" className="block rounded-md border bg-background p-2" max={last}
            value={op[k] ?? ''} onChange={e => { setPlan(undefined); setOp({ ...op, [k]: e.target.value }) }} />
        </label>)}
        <Button size="sm" variant="outline" onClick={() => { setPlan(undefined); setOp({ ...op, end: op.start }) }}>仅当月</Button>
        <Button size="sm" variant="outline" onClick={() => { setPlan(undefined); setOp({ ...op, end: last }) }}>延续至上月</Button>
      </fieldset>}
      {op.mode !== 'restore' && <p className="text-xs leading-5 text-muted-foreground">按本人有效账本、现有期初余额和账户首次可见月份推算。未见记录的账户不计入，外币按当前汇率折算，投资按账面余额统计。已删除账户、历史市值和存单可能无法还原。</p>}
      {plan && <>
        <p role="status">{op.mode === 'fill' && (plan.first ? '首笔 ' + plan.first + ' · 截至 ' + last + ' · 已有 ' + plan.existing + ' 个月 · ' : '上月及以前没有流水。')}
          {plan.rows.length ? '将更新 ' + plan.rows.length + ' 个月' : '没有需要更新的月份'}</p>
        <div className="max-h-[40dvh] divide-y overflow-y-auto">
          {plan.rows.map(({ month, before, after }) => <section key={month} className="space-y-1 py-3">
            <strong><RecordIcon kind="month" />{month}</strong>
            {(['assets', 'debt', 'net'] as const).map(k => {
              const a = before?.values?.[k], b = after.values?.[k]
              const delta = a != null && b != null && before?.currency === after.currency ? +(b - a).toFixed(2) : null
              return <div key={k} className="flex flex-wrap justify-between gap-1 tabular-nums">
                <span>{metrics[k]}</span>
                <span>{before && (a == null ? '—' : financeMoney(a, before.currency))}{before && ' → '}
                  {b == null ? '—' : financeMoney(b, after.currency)}
                  {delta != null && '（' + (delta > 0 ? '+' : '') + financeMoney(delta, after.currency) + '）'}</span>
              </div>
            })}
            {after.warnings.filter(w => !w.startsWith('按现有期初')).map(w => <p className="text-amber-600" key={w}>{w}</p>)}
          </section>)}
        </div>
      </>}
      {error && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-red-700 dark:text-red-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={() => close()}>取消</Button>
        <Button disabled={busy || plan?.rows.length === 0 || (range && (!op.start || !op.end || op.start > op.end || op.end > last))}
          onClick={run}>{busy ? '处理中…' : plan ? (op.mode === 'fill' ? '确认补齐' : '确认' + titles[op.mode]) : error ? '重新预览' : '预览变化'}</Button>
      </div>
    </DialogContent>
  </Dialog>
}
