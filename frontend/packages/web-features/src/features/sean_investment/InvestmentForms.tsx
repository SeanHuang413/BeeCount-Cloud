import { unlinkedAccounts } from './accountLinking'
import { financeRequestId } from '../sean_finance/financeRequestId'
import { useRef, useState } from 'react'
import type { InvestmentAccount, InvestmentData, InvestmentPosition, InvestmentPositionDraft, InvestmentTrade, InvestmentTradeDraft } from '@beecount/api-client'
import { Button, Input } from '@beecount/ui'
import { SeanLabelBadge } from '../../lib/SeanLabelBadge'
import { InvestmentKindField } from './InvestmentKindField'
import { actionNames, amount, localInput } from './format'

const selectClass = 'h-10 w-full rounded-md border bg-background px-2 text-sm'
const today = () => new Date().toLocaleDateString('sv-SE')
const blankPosition = (account: string): InvestmentPositionDraft => ({ account_link_id: account, name: '', code: '', kind: 'stock', label: '', current_price: null, price_date: null })

function InstrumentFields({ draft, setDraft, data, locked }: { draft: InvestmentPositionDraft; setDraft: (row: InvestmentPositionDraft) => void; data: InvestmentData; locked?: boolean }) {
  const change = (fields: Partial<InvestmentPositionDraft>) => setDraft({ ...draft, ...fields })
  return <div className="space-y-3"><label className="block text-sm">关联投资账户<select aria-label="品种投资账户" className={selectClass} disabled={locked} value={draft.account_link_id} onChange={e => change({ account_link_id: e.target.value })}>{data.accounts.map(row => <option key={row.id} value={row.id}>{row.name} · {row.currency}</option>)}</select></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">投资名称<Input aria-label="投资名称" required maxLength={120} value={draft.name} onChange={e => change({ name: e.target.value })} /></label><label className="text-sm">代码（选填）<Input aria-label="投资代码" maxLength={40} value={draft.code} onChange={e => change({ code: e.target.value })} /></label><InvestmentKindField value={draft.kind} positions={data.positions} onChange={kind => change({ kind })} /><label className="text-sm">自定义标签<Input aria-label="投资标签" list="investment-label-options" maxLength={80} placeholder="选择已有标签或直接输入" value={draft.label} onChange={e => change({ label: e.target.value })} /><datalist id="investment-label-options">{data.labels.map(label => <option key={label} value={label} />)}</datalist><span className="mt-1 block"><SeanLabelBadge name={draft.label.trim()} /></span></label><label className="text-sm">参考现价（原币，选填）<Input aria-label="投资现价" type="number" min="0" step="any" value={draft.current_price ?? ''} onChange={e => change({ current_price: e.target.value || null, price_date: e.target.value ? draft.price_date || today() : null })} /></label><label className="text-sm">价格日期<Input aria-label="投资价格日期" type="date" max={today()} required={draft.current_price != null} value={draft.price_date || ''} onChange={e => change({ price_date: e.target.value || null })} /></label></div><p className="text-xs text-muted-foreground">现价手动维护，留空显示待更新。</p></div>
}

export function InvestmentPositionForm({ data, old, account, busy, onSave }: { data: InvestmentData; old?: InvestmentPosition; account?: string; busy: boolean; onSave: (draft: InvestmentPositionDraft, request: string) => void }) {
  const request = useRef(financeRequestId())
  const [draft, setDraft] = useState<InvestmentPositionDraft>(old ? { account_link_id: old.account_link_id, name: old.name, code: old.code, kind: old.kind, label: old.label,
    current_price: old.current_price == null ? null : String(old.current_price), price_date: old.price_date } : blankPosition(account || data.accounts[0]?.id || ''))
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (!busy) onSave(draft, request.current) }}><InstrumentFields draft={draft} setDraft={setDraft} data={data} locked={Boolean(old)} /><Button disabled={busy || !draft.account_link_id || !draft.name.trim()} type="submit">{busy ? '正在保存…' : '保存品种资料'}</Button></form>
}

export function InvestmentTradeForm({ data, old, initialPosition, account, busy, onSave }: { data: InvestmentData; old?: InvestmentTrade; initialPosition?: string; account?: string; busy: boolean; onSave: (draft: InvestmentTradeDraft, request: string) => void }) {
  const request = useRef(financeRequestId())
  const [positionId, setPositionId] = useState(old?.position_id || initialPosition || 'new')
  const [instrument, setInstrument] = useState(blankPosition(account || data.accounts[0]?.id || ''))
  const [action, setAction] = useState<InvestmentTradeDraft['action']>(old?.action || 'buy')
  const [date, setDate] = useState(old ? localInput(new Date(old.happened_at)) : localInput())
  const [quantity, setQuantity] = useState(String(old?.quantity ?? '')), [price, setPrice] = useState(String(old?.unit_price ?? ''))
  const [fee, setFee] = useState(String(old?.fee ?? 0)), [cash, setCash] = useState(String(old?.cash_amount ?? '')), [note, setNote] = useState(old?.note || '')
  const trading = ['buy', 'sell', 'rights'].includes(action)
  const shareOnly = action === 'bonus' || action === 'split'
  const reinvest = action === 'reinvest'
  const hasQuantity = trading || shareOnly || reinvest
  const hasFee = trading || action === 'dividend' || reinvest
  const position = data.positions.find(row => row.id === positionId)
  const currency = position?.currency || data.accounts.find(row => row.id === instrument.account_link_id)?.currency || 'CNY'
  const gross = Math.round(Number(quantity) * Number(price) * 100) / 100
  const movement = shareOnly || reinvest ? 0 : trading ? action === 'sell' ? gross - Number(fee) : -gross - Number(fee) : action === 'fee' ? -Number(cash) : Number(cash) - Number(fee)
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (busy || !date) return; onSave({ position_id: positionId === 'new' ? null : positionId,
    new_position: positionId === 'new' ? instrument : null, action, happened_at: new Date(date).toISOString(), quantity: hasQuantity ? quantity : '0', unit_price: trading ? price : '0',
    fee: hasFee ? fee : '0', cash_amount: trading || shareOnly ? '0' : cash, note }, request.current) }}>
    <label className="block text-sm">投资品种<select aria-label="交易投资品种" className={selectClass} disabled={Boolean(old)} value={positionId} onChange={e => setPositionId(e.target.value)}><option value="new" disabled={shareOnly || reinvest}>新增品种并登记本次交易</option>{data.positions.filter(row => !account || row.account_link_id === account || row.id === old?.position_id).map(row => <option key={row.id} value={row.id}>{row.name} {row.code} · {row.account_name}</option>)}</select></label>
    {(shareOnly || reinvest) && positionId === 'new' ? <p className="text-sm text-amber-700 dark:text-amber-400">请选择已有持仓品种，特殊份额变动不能作为第一笔交易。</p> : null}
    {positionId === 'new' ? <div className="rounded-lg border p-3"><InstrumentFields draft={instrument} setDraft={setInstrument} data={data} /></div> : null}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">交易类型<select aria-label="投资交易类型" className={selectClass} value={action} onChange={e => setAction(e.target.value as InvestmentTradeDraft['action'])}>{Object.entries(actionNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label className="text-sm">发生时间<Input aria-label="投资成交时间" type="datetime-local" required value={date} max={localInput()} onChange={e => setDate(e.target.value)} /></label>
      {hasQuantity ? <label className="text-sm">{action === 'split' ? '变动后总份额（非增加量）' : shareOnly || reinvest ? '增加份额' : '数量（股／份）'}<Input aria-label="投资成交数量" type="number" required min="0.00000001" step="0.00000001" value={quantity} onChange={e => setQuantity(e.target.value)} /></label> : null}
      {trading ? <label className="text-sm">成交单价（{currency}）<Input aria-label="投资成交单价" type="number" required min="0" step="0.00000001" value={price} onChange={e => setPrice(e.target.value)} /></label> : null}
      {!trading && !shareOnly ? <label className="text-sm">{action === 'fee' ? '独立费用金额' : reinvest ? '用于再投的分红总额（扣费前）' : '分红金额'}（{currency}）<Input aria-label="投资现金金额" type="number" min="0.01" step="0.01" required value={cash} onChange={e => setCash(e.target.value)} /></label> : null}
      {hasFee ? <label className="text-sm">手续费及税费（{currency}）<Input aria-label="投资交易费用" type="number" min="0" step="0.01" required value={fee} onChange={e => setFee(e.target.value)} /></label> : null}
    </div>
    {shareOnly ? <p className="text-sm text-amber-700 dark:text-amber-400">不改变总成本及现金，按新份额重算平均成本。早于或同日的参考价会清空，请重新填写除权后的价格；份额目标保持原数值。</p> : null}
    {reinvest ? <p className="text-sm text-muted-foreground">净分红同时计入分红收益和新增持仓成本，现金净变动为零。此处只登记再投部分；现金领取部分另记分红，避免重复登记。</p> : null}
    <p className="rounded-lg bg-muted/40 p-3 text-sm">本次现金变动（预计） {amount(Number.isFinite(movement) ? movement : 0, currency)}</p><label className="block text-sm">备注<Input aria-label="投资交易备注" maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label><p className="text-xs text-muted-foreground">仅保存投资台账；特殊份额变动须有此前持仓，配股按实际支付增加成本。</p><Button disabled={busy || !data.accounts.length || ((shareOnly || reinvest) && positionId === 'new')} type="submit">{busy ? '正在保存…' : '保存交易并重算持仓'}</Button>
  </form>
}

export function InvestmentLinkForm({ data, busy, onSave }: { data: InvestmentData; busy: boolean; onSave: (id: string, request: string) => void }) {
  const request = useRef(financeRequestId())
  const available = unlinkedAccounts(data)
  const [selected, setSelected] = useState(available[0]?.id || '')
  if (!available.length) return <p>{data.sources.length ? '所有投资账户均已关联。' : '请先在账户管理中创建投资账户。'}</p>
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (selected && !busy) onSave(selected, request.current) }}><p className="text-sm text-muted-foreground">选择已有投资账户，即可开始登记买卖。</p><select aria-label="选择现有投资账户" className={selectClass} value={selected} onChange={e => setSelected(e.target.value)}>{available.map(row => <option key={row.id} value={row.id}>{row.name} · {row.currency}</option>)}</select><Button type="submit" disabled={busy || !selected}>关联账户</Button></form>
}

export function InvestmentCashForm({ row, busy, onSave }: { row: InvestmentAccount; busy: boolean; onSave: (amount: string | null, date: string | null, request: string) => void }) {
  const request = useRef(financeRequestId())
  const [value, setValue] = useState(row.cash == null ? '' : String(row.cash)), [date, setDate] = useState(localInput())
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (!busy) onSave(value || null, value ? new Date(date).toISOString() : null, request.current) }}><p className="text-sm">{row.name} · {row.currency}</p><p className="text-xs text-muted-foreground">填写对应时间的实际可用现金，此前变动视为已包含。</p><label className="block text-sm">确认可用现金<Input aria-label="投资核对现金" type="number" min="0" step="0.01" value={value} onChange={e => setValue(e.target.value)} placeholder="留空清除现金基准，恢复待核对" /></label><label className="block text-sm">现金对应时间<Input aria-label="投资现金对应时间" type="datetime-local" max={localInput()} required={Boolean(value)} value={date} onChange={e => setDate(e.target.value)} /></label><Button type="submit" disabled={busy}>{value ? '保存现金核对基准' : '清除现金基准'}</Button></form>
}
