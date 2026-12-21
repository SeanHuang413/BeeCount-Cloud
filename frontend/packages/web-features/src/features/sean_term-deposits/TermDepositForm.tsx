import { termRequestId } from './termRequestId'
import { useState } from 'react'
import type { ReadLedger, SeanTermAccount, SeanTermDeposit, SeanTermDraft, SeanTermLabel, SeanTermRenewal } from '@beecount/api-client'
import { Button, Input } from '@beecount/ui'
import { financeMoney as money } from '../sean_finance/format'
import { availablePrincipal, estimatedInterest, exceedsPrincipal, needsBankInterest, renewalPrincipal, TERM_OPTIONS, termMaturity } from './calculations'
import { useInterestPosting } from './InterestPosting'

const dateKey = () => new Date().toLocaleDateString('sv-SE')
const selectClass = 'h-10 w-full rounded-md border bg-background px-2 text-sm'
const labelClass = 'space-y-1 text-sm'

export function TermDepositForm({ accounts, old, renew, busy, onSave, token, ledger, labels, onManageLabels }: {
  labels: SeanTermLabel[]; onManageLabels: () => void
  token: string; ledger: ReadLedger | null
  accounts: SeanTermAccount[]; old?: SeanTermDeposit; renew?: boolean; busy: boolean
  onSave: (body: SeanTermDraft | SeanTermRenewal) => void
}) {
  const [requestId] = useState(termRequestId)
  const [label, setLabel] = useState(old?.label_id || '')
  const [bank, setBank] = useState(accounts.find(a => a.id === old?.account_id)?.bank_name || accounts[0]?.bank_name || '')
  const [account, setAccount] = useState(old?.account_id || accounts[0]?.id || '')
  const [title, setTitle] = useState(old ? `${old.title}${renew ? ' · 续存' : ''}`.slice(0, 120) : '')
  const [principal, setPrincipal] = useState(String(old?.principal || ''))
  const [rate, setRate] = useState(String(old?.annual_rate ?? ''))
  const [months, setMonths] = useState(old?.term_months || 12)
  const [start, setStart] = useState(old ? renew ? old.maturity_date : old.start_date : dateKey())
  const [end, setEnd] = useState(old && !renew ? old.maturity_date : termMaturity(old?.maturity_date || dateKey(), old?.term_months || 12))
  const [interest, setInterest] = useState(String(renew ? old?.expected_interest ?? 0 : 0))
  const [roll, setRoll] = useState(String(renew ? old?.expected_interest ?? 0 : 0))
  const [topUp, setTopUp] = useState('0')
  const [override, setOverride] = useState(!renew && old?.interest_override != null ? String(old.interest_override) : '')
  const [note, setNote] = useState(renew ? '' : old?.note || '')
  const source = accounts.find(a => a.id === account)
  const posting = useInterestPosting(token, ledger, source?.currency || old?.currency || 'CNY', interest)
  const amount = renew && old ? renewalPrincipal(old.principal, Number(roll), Number(topUp)) : Number(principal)
  const requiresBankInterest = needsBankInterest(start, months, end)
  const estimated = override !== '' ? Number(override) : requiresBankInterest ? null : estimatedInterest(amount, Number(rate), months)
  const available = source ? availablePrincipal(source.cash_balance ?? 0, old?.account_id === source.id && old.status === 'active' ? old.principal : 0, renew && posting.automatic ? Number(interest) : 0) : 0
  const overCapacity = exceedsPrincipal(amount, available)
  const invalid = !source || source.review_required || !title.trim() || !(amount > 0) || overCapacity || (requiresBankInterest && override === '') || !rate.trim() || !Number.isFinite(Number(rate)) || Number(rate) < 0 || Number(rate) > 100 || !start || !end || end <= start || start > dateKey()
    || Boolean(renew && (Number(roll) > Number(interest) || !posting.valid))
  const dates = (value: string, term: number) => { setStart(value); setMonths(term); setEnd(termMaturity(value, term)); setOverride('') }

  return <form className="space-y-4" onSubmit={event => {
    event.preventDefault(); if (invalid || busy) return
    const shared = { request_id: requestId, title: title.trim(), annual_rate: rate, term_months: months,
      start_date: start, maturity_date: end, interest_override: override === '' ? null : override, note, label_id: label || null }
    if (renew && old) onSave({ ...shared, ...posting.payload, revision: old.revision, actual_interest: interest, roll_interest: roll, top_up: topUp })
    else onSave({ ...shared, account_id: account, principal })
  }}>
    <div className="grid gap-3 sm:grid-cols-2"><label className={labelClass}><span>银行（来自现有账户）</span><select aria-label="选择银行" className={selectClass} value={bank} disabled={renew} onChange={e => { setBank(e.target.value); setOverride(''); setAccount(accounts.find(a => a.bank_name === e.target.value)?.id || '') }}>{[...new Set(accounts.map(a => a.bank_name))].map(name => <option key={name}>{name}</option>)}</select></label>
      <label className={labelClass}><span>关联账户</span><select aria-label="关联银行账户" className={selectClass} value={account} disabled={renew} onChange={e => { setAccount(e.target.value); setOverride('') }}>{accounts.filter(a => a.bank_name === bank).map(a => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select></label></div>
    {source ? <p className="text-xs text-muted-foreground">账户总余额 {money(source.balance, source.currency)}；本次最多可登记本金 {money(available, source.currency)}。登记本金不改变余额；续存时自动入账的实际利息会增加余额。</p> : <p className="text-destructive">找不到可关联的银行储蓄账户，请先在现有账户中维护银行信息。</p>}
    <label className={labelClass}><span>存单名称</span><Input aria-label="存单名称" required maxLength={120} value={title} onChange={e => setTitle(e.target.value)} /></label>
    <div className="flex flex-wrap items-end gap-2"><label className={`${labelClass} min-w-0 flex-1`}><span>定期标签（分类）</span><select aria-label="存单标签" className={selectClass} value={label} onChange={e => setLabel(e.target.value)}><option value="">未分类</option>{labels.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><Button type="button" variant="outline" disabled={busy} onClick={onManageLabels}>管理标签</Button></div>
    {renew && old ? <div className="space-y-3 rounded-lg border p-3"><p className="text-sm">原本金 {money(old.principal, old.currency)}</p><div className="grid gap-3 sm:grid-cols-3"><label className={labelClass}>实际到账利息<Input aria-label="实际到账利息" type="number" min="0" step="0.01" required value={interest} onChange={e => setInterest(e.target.value)} /></label><label className={labelClass}>其中转存利息<Input aria-label="转存利息" type="number" min="0" max={interest} step="0.01" required value={roll} onChange={e => { setRoll(e.target.value); setOverride('') }} /></label><label className={labelClass}>从活期追加本金<Input aria-label="追加本金" type="number" min="0" step="0.01" required value={topUp} onChange={e => { setTopUp(e.target.value); setOverride('') }} /></label></div><p className="text-xs text-muted-foreground">已按预计利息预填实际利息及转存利息，请按银行到账结果核对。</p>{posting.fields}<p className="text-sm font-medium">新本金 {money(amount || 0, old.currency)}</p></div> : <label className={labelClass}>本金（{source?.currency || '原币'}）<Input aria-label="存款本金" type="number" min="0.01" step="0.01" required value={principal} onChange={e => { setPrincipal(e.target.value); setOverride('') }} /></label>}
    <div className="grid gap-3 sm:grid-cols-2"><label className={labelClass}>起息日期<Input aria-label="起息日期" type="date" max={dateKey()} required value={start} onChange={e => dates(e.target.value, months)} /></label><label className={labelClass}>存期<select aria-label="定期存期" className={selectClass} value={months} onChange={e => dates(start, Number(e.target.value))}>{TERM_OPTIONS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label><label className={labelClass}>到期日期<Input aria-label="到期日期" type="date" required min={start} value={end} onChange={e => { setEnd(e.target.value); setOverride('') }} /><small className="text-xs text-muted-foreground">按存期自动生成，可按银行存单校正。</small></label><label className={labelClass}>年利率（%）<Input aria-label="年利率" type="number" min="0" max="100" step="0.000001" required value={rate} onChange={e => { setRate(e.target.value); setOverride('') }} /></label></div>
    <label className={labelClass}>银行确认的预计利息（{requiresBankInterest ? '必填' : '选填'}）<Input aria-label="银行确认预计利息" required={requiresBankInterest} type="number" min="0" step="0.01" placeholder="留空按本金 × 年利率 × 月数 ÷ 12 估算" value={override} onChange={e => setOverride(e.target.value)} /></label>
    {requiresBankInterest ? <p role="alert" className="text-sm text-amber-700 dark:text-amber-400">到期日与所选存期不一致，请填写银行确认的预计利息，或调整日期与存期。</p> : null}<div className="rounded-lg bg-muted/30 p-3 text-sm"><p>预计利息 {estimated == null ? '待银行确认' : money(Number.isFinite(estimated) ? estimated : 0, source?.currency || 'CNY')}</p><p className="mt-1 font-semibold">到期本息 {estimated == null ? '待银行确认' : money(Number.isFinite(amount + estimated) ? amount + estimated : 0, source?.currency || 'CNY')}</p><p className="mt-2 text-xs text-muted-foreground">按整存整取单利估算；实际以银行存单及到账为准。预计利息不增加当前资产。</p></div>
    <label className={labelClass}>备注<Input aria-label="存单备注" maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label>
    {source?.review_required ? <p role="alert" className="text-sm text-destructive">账户币种与已有存单不一致，请先核对并处理原存单。</p> : source && overCapacity ? <p role="alert" className="text-sm text-destructive">本金超出可登记余额，请核对追加金额、实际利息和其他存单。</p> : null}
    <Button type="submit" disabled={busy || invalid}>{busy ? '正在保存…' : renew ? '确认续存并保留旧存单' : old ? '保存修改' : '登记已有定期'}</Button>
  </form>
}
