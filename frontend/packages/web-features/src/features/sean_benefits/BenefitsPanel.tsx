import { clearReportReads } from '@beecount/api-client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw, ShieldCheck } from 'lucide-react'
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogTitle } from '@beecount/ui'
import { changeBenefit, fetchBenefits, type BenefitAccount } from '@beecount/api-client'
import { financeMoney } from '../sean_finance/format'
import { termRequestId } from '../sean_term-deposits/termRequestId'
import { localDay, parseCents } from './summary'
import { DashboardHelp } from '../sean_dashboard/Help'
import { BenefitReport, type Draft } from './BenefitReport'

const benefitsHelp = '个人账户跨账本共享。流水仅保存在云端，手机同步账户余额，不计入日常收支和预算。'

const input = 'mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm'

export function BenefitsPanel({ token, version }: { token: string; version: number }) {
  const [accounts, setAccounts] = useState<BenefitAccount[]>()
  const [error, fail] = useState('')
  const [loading, setLoading] = useState(true)
  const [draft, edit] = useState<Draft>()
  const [notice, notify] = useState('')
  const generation = useRef(0)
  const load = useCallback(async () => {
    const id = ++generation.current
    setLoading(true)
    fail('')
    try {
      const data = await fetchBenefits(token)
      if (generation.current === id) setAccounts(data)
    } catch (e) {
      if (generation.current === id) fail(e instanceof Error ? e.message : '读取失败，请刷新重试')
    } finally {
      if (generation.current === id) setLoading(false)
    }
  }, [token])
  useEffect(() => {
    void load()
    return () => { generation.current++ }
  }, [load, version])
  const target = accounts?.find(a => a.id === draft?.account.id)
  return <main className="mx-auto max-w-[1440px] space-y-3 text-sm sm:space-y-4">
    <header className="flex items-center justify-between gap-2 sm:items-start sm:gap-3">
      <div>
        <div className="flex items-center">
          <h1 className="flex items-center gap-1.5 text-base font-bold sm:gap-2 sm:text-2xl sm:font-semibold">
            <ShieldCheck className="size-5 text-primary sm:size-6" />保障与权益
          </h1>
          <span className="inline-flex"><DashboardHelp title="保障与权益说明" text={benefitsHelp} /></span>
        </div>

      </div>
      <Button variant="outline" aria-label="刷新" className="max-sm:w-10 max-sm:border-0 max-sm:px-0 max-sm:bg-transparent"
        disabled={loading} onClick={() => { clearReportReads(); void load() }}>
        <RefreshCw className={'size-4 sm:mr-2' + (loading ? ' animate-spin' : '')} /><span className="hidden sm:inline">刷新</span>
      </Button>
    </header>
    {error && <p role="alert" className="text-destructive">读取失败，暂不能修改。{error}</p>}
    {notice && <p role="status" className="text-sm text-primary">{notice}</p>}
    {!accounts && loading && <p role="status">正在读取保障账户…</p>}
    {accounts?.length === 0 && <Card className="space-y-2 p-6"><h2 className="font-semibold">还没有保障账户</h2>
      <p className="text-sm text-muted-foreground">请先在官方「账户」中创建社会保障或保险类型的账户，填写现有余额。社保、医保和公积金可分别建户。</p></Card>}
    {!!accounts?.length && <BenefitReport accounts={accounts} disabled={loading || !!error}
      edit={edit} clearNotice={() => notify('')} />}
    {draft && <EntryDialog token={token} draft={draft} stale={draft.account.revision !== target?.revision || !!error || loading}
      close={() => edit(undefined)} saved={() => {
        edit(undefined)
        notify(draft.action === 'reconcile' ? '已记录外部差额，官方余额未改变。' : '已保存。手机完成同步后可查看账户余额。')
        void load()
      }} />}
  </main>
}

function EntryDialog({ token, draft, stale, close, saved }: {
  token: string; draft: Draft; stale: boolean; close: () => void; saved: () => void
}) {
  const { account, action, entry } = draft
  const [label, setLabel] = useState(entry?.label ?? '')
  const [note, setNote] = useState(entry?.note ?? '')
  const [day, setDay] = useState(entry?.day ?? localDay())
  const [sign, setSign] = useState((entry?.cents ?? 1) > 0 ? 1 : -1)
  const [amount, setAmount] = useState(entry ? (Math.abs(entry.cents) / 100).toFixed(2) : '')
  const [error, fail] = useState('')
  const [busy, saving] = useState(false)
  const guard = useRef(false)
  const retry = useRef<{ key: string; id: string }>()
  const money = (n: number) => financeMoney(n / 100, account.currency)
  const form = action === 'create' || action === 'edit'
  const cents = form ? sign * parseCents(amount) : 0
  const next = account.balance + cents - (entry?.cents ?? 0)
  const title = { create: '新增流水', edit: '编辑流水', delete: '删除流水', reconcile: '确认外部余额' }[action]
  const invalid = stale || (form && (!label.trim() || !cents || !day || day > localDay())) || next < 0

  async function submit() {
    if (guard.current || invalid) return
    guard.current = true
    saving(true)
    fail('')
    try {
      const fields = { account_id: account.id, action, revision: account.revision, entry_id: entry?.id,
        ...(form ? { label, day, note, cents } : {}) }
      const key = JSON.stringify(fields)
      if (retry.current?.key !== key) retry.current = { key, id: termRequestId() }
      await changeBenefit(token, { ...fields, request_id: retry.current.id })
      saved()
    } catch (e) {
      fail(e instanceof Error ? e.message : '保存失败，请刷新核对后重试')
    } finally { guard.current = false; saving(false) }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) close() }}>
    <DialogContent className="max-h-[90vh] overflow-auto sm:max-w-md">
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{account.name} · {account.currency}　当前余额 {money(account.balance)}</DialogDescription>
      <form className="space-y-4 text-sm" onSubmit={e => { e.preventDefault(); void submit() }}>
        {form && <fieldset disabled={busy} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">{[1, -1].map(v => <Button key={v} type="button" variant={sign === v ? 'default' : 'outline'}
            aria-pressed={sign === v} onClick={() => setSign(v)}>{v > 0 ? '增加' : '减少'}</Button>)}</div>
          <label className="block">金额<input className={input} inputMode="decimal" value={amount} placeholder="0.00" onChange={e => setAmount(e.target.value)} /></label>
          {amount && !cents && <p className="text-expense">请输入正数，最多两位小数。</p>}
          <label className="block">日期<input type="date" className={input} value={day} max={localDay()} onChange={e => setDay(e.target.value)} /></label>
          <label className="block">项目<input className={input} value={label} maxLength={100} placeholder="例如单位缴纳、医保划入、购药" onChange={e => setLabel(e.target.value)} /></label>
          {action === 'create' && !!account.recent_labels?.length && (
            <div role="group" aria-label="最近项目" className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">最近项目</span>
              {account.recent_labels.map(name => (
                <Button key={name} type="button" size="sm" variant="outline" aria-pressed={label === name}
                  className="h-auto min-h-9 max-w-full whitespace-normal break-all px-2 text-xs aria-pressed:border-primary aria-pressed:bg-primary/10"
                  onClick={() => setLabel(name)}>{name}</Button>
              ))}
            </div>
          )}
          <label className="block">备注（可选）<input className={input} value={note} maxLength={300} onChange={e => setNote(e.target.value)} /></label>
        </fieldset>}
        {action === 'delete' && <p>删除「{entry?.label}」将撤销这笔变动，无法恢复。</p>}
        {action === 'reconcile' ? <p>流水推算余额为 {money(account.expected)}。确认后按官方余额补记差额 {money(account.balance - account.expected)}，不会修改官方余额。此条核对记录不可编辑或删除。</p> :
          <p className="rounded-lg bg-muted p-3">保存后余额　<strong>{money(next)}</strong>{next < 0 && '（余额不能为负）'}</p>}
        {(stale || error) && <p role="alert" className="text-destructive">{stale ? '账户已变化，请关闭后重新核对。' : error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
          <Button type="submit" disabled={busy || invalid}>{busy ? '保存中…' : title}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>
}
