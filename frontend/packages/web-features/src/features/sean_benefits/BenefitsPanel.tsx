import { clearReportReads } from '@beecount/api-client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus, RefreshCw, ShieldCheck } from 'lucide-react'
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogTitle } from '@beecount/ui'
import { changeBenefit, fetchBenefits, type BenefitAccount, type BenefitChange, type BenefitEntry } from '@beecount/api-client'
import { financeMoney } from '../sean_finance/format'
import { termRequestId } from '../sean_term-deposits/termRequestId'
import { localDay, parseCents } from './summary'

const input = 'mt-1 block w-full rounded-lg border bg-background px-3 py-2 text-sm'
type Draft = { account: BenefitAccount; action: BenefitChange['action']; entry?: BenefitEntry }

export function BenefitsPanel({ token, version }: { token: string; version: number }) {
  const [accounts, setAccounts] = useState<BenefitAccount[]>()
  const [selected, select] = useState('')
  const [error, fail] = useState('')
  const [loading, setLoading] = useState(true)
  const [draft, edit] = useState<Draft>()
  const [notice, notify] = useState('')
  const [limit, more] = useState(50)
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
  const account = accounts?.find(a => a.id === selected) ?? accounts?.[0]
  const money = (cents: number) => financeMoney(cents / 100, account?.currency || 'CNY')
  const writable = account && !loading && !error && !account.blocked && account.balance === account.expected
  return <main className="mx-auto max-w-[1440px] space-y-5">
    <header className="flex items-start justify-between gap-3">
      <div><h1 className="flex items-center gap-2 text-2xl font-semibold"><ShieldCheck className="text-primary" />保障与权益</h1>
        <p className="mt-2 text-sm text-muted-foreground">个人账户跨账本共享。流水仅保存在云端，手机同步账户余额，不计入日常收支和预算。</p></div>
      <Button variant="outline" disabled={loading} onClick={() => { clearReportReads(); void load() }}><RefreshCw className={loading ? 'mr-2 size-4 animate-spin' : 'mr-2 size-4'} />刷新</Button>
    </header>
    {error && <p role="alert" className="text-destructive">读取失败，暂不能修改。{error}</p>}
    {notice && <p role="status" className="text-sm text-primary">{notice}</p>}
    {!accounts && loading && <p role="status">正在读取保障账户…</p>}
    {accounts?.length === 0 && <Card className="space-y-2 p-6"><h2 className="font-semibold">还没有保障账户</h2>
      <p className="text-sm text-muted-foreground">请先在官方「账户」中创建社会保障或保险类型的账户，填写现有余额。社保、医保和公积金可分别建户。</p></Card>}
    {accounts && account && <div className="grid items-start gap-5 lg:grid-cols-[minmax(240px,1fr)_3fr]">
      <Card className="space-y-2 p-3">
        <h2 className="px-2 py-1 text-sm font-medium text-muted-foreground">保障账户 · {accounts.length}</h2>
        {accounts.map(a => <button key={a.id} aria-pressed={account.id === a.id}
          onClick={() => { select(a.id); more(50); notify('') }}
          className={'flex w-full flex-wrap items-center justify-between gap-2 rounded-lg p-3 text-left text-sm hover:bg-muted ' +
            (a.id === account.id ? 'bg-primary/10 font-semibold text-primary' : '')}>
          <span className="break-all">{a.name}</span><span className="tabular-nums">{financeMoney(a.balance / 100, a.currency)}</span>
          {a.expected !== a.balance && <span className="text-xs text-expense">待核对</span>}
        </button>)}
      </Card>
      <div className="min-w-0 space-y-4">
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="break-all font-semibold">{account.name} · {account.currency}</h2>
              <p className="mt-1 text-xs text-muted-foreground">{account.account_type === 'insurance' ? '按保单现金价值记账，不使用保额或累计保费。' : '记录实际划入个人账户的金额及支取。'}</p></div>
            <Button disabled={!writable} onClick={() => edit({ account, action: 'create' })}><Plus className="mr-1 size-4" />新增流水</Button>
          </div>
          <div className="grid gap-3 rounded-lg bg-muted/50 p-4 sm:grid-cols-3">
            {([['官方余额', account.balance], ['期初余额', account.opening], ['累计变动', account.expected - account.opening]] as const).map(([label, value]) =>
              <div key={label}><p className="text-xs text-muted-foreground">{label}</p>
                <strong className="mt-1 block break-all text-xl tabular-nums">{money(value)}</strong></div>)}
          </div>
          {account.blocked ? <p role="alert" className="text-expense">{account.blocked}</p> :
            account.balance !== account.expected ? <div role="alert" className="space-y-2 text-sm">
              <p className="text-expense">官方余额已变化。流水推算 {money(account.expected)}，差额 {money(account.balance - account.expected)}。</p>
              <Button disabled={loading || !!error} variant="outline" onClick={() => edit({ account, action: 'reconcile' })}>核对外部变动</Button>
            </div> : <p className="text-xs text-muted-foreground">首次录入以现有余额为起点，请勿重复补录已包含的金额。补记历史流水也会改变当前余额。</p>}
        </Card>
        <Card className="p-5">
          <h2 className="mb-2 font-semibold">权益流水 · {account.entries.length} 笔</h2>
          {!account.entries.length && <p className="py-8 text-center text-sm text-muted-foreground">暂无流水，可从下一笔变动开始记录。</p>}
          <div className="divide-y">{account.entries.slice(0, limit).map(entry =>
            <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0 flex-1"><p className="break-all font-medium">{entry.label}</p>
                <p className="mt-1 break-all text-xs text-muted-foreground">{entry.day}　{entry.note}</p></div>
              <strong className={entry.cents > 0 ? 'text-income' : 'text-expense'}>{entry.cents > 0 ? '+' : ''}{money(entry.cents)}</strong>
              {entry.kind === 'manual' && <div className="flex gap-3">
                <button disabled={!writable} className="text-primary disabled:opacity-40" onClick={() => edit({ account, action: 'edit', entry })}>编辑</button>
                <button disabled={!writable} className="text-destructive disabled:opacity-40" onClick={() => edit({ account, action: 'delete', entry })}>删除</button>
              </div>}
            </div>)}</div>
          {account.entries.length > limit && <Button variant="ghost" onClick={() => more(limit + 50)}>加载更多</Button>}
        </Card>
      </div>
    </div>}
    {draft && <EntryDialog token={token} draft={draft} stale={draft.account.revision !== account?.revision || !!error}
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
