import { RecordIcon } from '../sean_shared/RecordIcon'
import { AccountBrand } from '../../components/AccountBrand'
import { useAccountSort } from './useAccountSort'
import { compareAccounts, rankAccounts, type Ranks } from './accountSort'
import type { CardSettings } from '@beecount/api-client'
import { Settings2 } from 'lucide-react'
import { PlanDialog } from './PlanDialog'
import { PlanCalendar } from './PlanCalendar'
import { LoanDetails } from './LoanDetails'
import { PlanRows } from './PlanRows'
import { monthKey } from './plans'
import { DashboardHelp } from '../sean_dashboard/Help'
import { useMemo, useState } from 'react'
import { CalendarDays, ChevronRight, CreditCard } from 'lucide-react'
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@beecount/ui'
import type { WorkspaceTransaction as Tx } from '@beecount/api-client'
import { ReportHelp } from '../../lib/ReportHelp'
import { formatCreditCycleRange } from '../../lib/creditCardStatement'
import { analyzeCards, displayCard, entryKind, summarize, type AnalyzedCard, type CardData } from './analysis'

const number = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const money = (value: number | null) => value === null ? '—' : number.format(value)
const day = (d: Date) => d.toLocaleDateString('zh-CN')
const name = (c: AnalyzedCard) => c.account.name + (c.account.card_last_four ? ' · ' + c.account.card_last_four : '')
const countdown = (days: number) => days === 0 ? '今天' : days + ' 天后'
const muted = 'text-xs text-muted-foreground'
const heading = 'text-lg font-semibold tracking-tight'
type Detail = { title: string; items: Tx[]; card?: AnalyzedCard }

type Save = (settings: CardSettings, saved:()=>void) => Promise<void>
export function SeanCreditCardsPanel(data: CardData & {save:Save; user?:string; pending?: 'statements' | 'repayments'}) {
  const { accounts, rows, total, now, from, plans, statementError, repayments, save } = data
  const cards = useMemo(() => {
    if (data.pending === 'statements') return []
    const visible = data.pending === 'repayments'
      ? accounts.filter(a => !plans?.some(p => p.account === a.id)) : accounts
    return analyzeCards({ accounts: visible, rows, total, now, from, plans, statementError, repayments })
  }, [accounts, rows, total, now, from, plans, statementError, repayments, data.pending])
  const ranks = useMemo(() => data.pending ? new Map() : rankAccounts(rows, cards, now), [rows, cards, now, data.pending])
  const [filter, setFilter] = useState('全部')
  const groups = new Map<string, AnalyzedCard[]>()
  for (const c of cards) {
    const type = c.account.account_type === 'loan' ? '贷款' : '信用卡'
    if (filter !== '全部' && filter !== type) continue
    const key = c.currency || '币种未设 · ' + c.account.id
    const group = groups.get(key) ?? []
    group.push(c)
    groups.set(key, group)
  }
  const [choice, setChoice] = useState('')
  if (data.pending) {
    const ordinary = new Map(cards.filter(c => !c.settings).map(c => [c.account.id, c.due]))
    return <section aria-busy="true" className="space-y-2">
      <p role="status" className={muted}>{data.pending === 'statements' ? '正在读取账单…' : '正在核对分期还款…'}</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{accounts.map(a =>
        <Card key={a.id} className="space-y-2 p-3">
          <h3 className="truncate font-semibold">{a.name}{a.card_last_four && ' · ' + a.card_last_four}</h3>
          <div className="grid grid-cols-2 gap-2">
            <div><p className={muted}>当前欠款 · {a.currency}</p><b>{money(Math.max(0, -(a.balance ?? a.initial_balance ?? 0)))}</b></div>
            <div><p className={muted}>本期待还</p><b>{money(ordinary.get(a.id) ?? null)}</b></div>
          </div>
        </Card>)}</div>
    </section>
  }
  const selected = groups.has(choice) ? choice : [...groups.keys()][0]
  const partial = rows.length < total
  const oldest = partial && rows.length ? new Date(rows[rows.length - 1].happened_at) : from
  const labels = Array.from(groups, ([key, list]) => ({
    key, text: (list[0].currency || name(list[0]) + '（币种未设）') + ' · ' + list.length + ' 个账户',
  }))
  return <div className="space-y-2 sm:space-y-4">
    <div className="flex gap-2">
      {['全部','信用卡','贷款'].map(type => <Button key={type} size="sm" variant={filter===type?'default':'outline'}
        aria-pressed={filter===type} onClick={()=>setFilter(type)}>{type}</Button>)}
    </div>
    {!selected && <p className={muted}>暂无{filter}账户。</p>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-2">
        {labels.map(({ key, text }) => <Button key={key} size="sm" variant={key === selected ? 'default' : 'outline'}
          aria-pressed={key === selected} onClick={() => setChoice(key)}>{text}</Button>)}
      </div>
      <DashboardHelp title="工作区流水" text={`${day(oldest)} 至今，已读取 ${rows.length} / ${total} 笔。更新于 ${now.toLocaleTimeString('zh-CN')}。`}/>
    </div>
    {plans === null && <p role="alert" className="text-sm text-destructive">还款设置读取失败，应还金额暂停显示，请刷新。</p>}
    {statementError && <p role="alert" className="text-sm text-destructive">普通账单与消费流水读取失败，请刷新。分期还款单独查询。</p>}
    {plans?.some(s=>accounts.some(a=>a.id===s.account) && !repayments?.has(s.account)) && <p role="alert" className="text-sm text-destructive">部分还款流水读取失败，请刷新。未使用普通账单代替。</p>}
    {partial && <p role="alert" className="text-sm text-expense">流水读取不全（上限 10,000 笔）。消费和费用仅含已读记录，缺失月份不按零计算，普通账期不完整时不估算应还，分期单独查询。</p>}
    {selected && <Center ranks={ranks} user={data.user} key={filter + selected + monthKey(now)} statementError={statementError} save={save} ready={plans!==null} cards={groups.get(selected)!} now={now} cutoff={oldest} partial={partial} />}
  </div>
}

function Center({ ranks, user, cards, now, cutoff, partial, save, ready, statementError }: {
  ranks: Ranks; user?: string
  statementError?: boolean
  save:Save; ready:boolean
  cards: AnalyzedCard[]; now: Date; cutoff: Date; partial: boolean
}) {
  const sort = useAccountSort('credit_card', user)
  const [focusPlan,focus] = useState<number|null>(null)
  const [manageId, setManageId] = useState<string | null>(null)
  const manage = cards.find(card => card.account.id === manageId)
  const setManage = (card: AnalyzedCard | null) => setManageId(card?.account.id ?? null)
  const hasPlans = cards.some(c=>c.plan?.active.length)
  const [loanId,setLoanId]=useState<string|null>(null)
  const loan=cards.find(c=>c.account.id===loanId)
  const [selection, setSelection] = useState<{ account: string } | { month: string } | 'fees' | null>(null)
  const [cardId, setCardId] = useState('')
  const stats = summarize(cards)
  const currency = cards[0].currency || '账户原币'
  const skipped = cards.reduce((n, c) => n + c.skipped, 0)
  const creditCards = cards.filter(c=>c.account.account_type!=='loan')
  const selected = cardId && creditCards.some(c => c.account.id === cardId) ? creditCards.filter(c => c.account.id === cardId) : creditCards
  const fees = selected.flatMap(c => c.fees).sort(newest)
  const months = cards[0].months.map(({ date }, i) => ({
    date,
    items: selected.flatMap(c => c.months[i].items).sort(newest),
    amount: selected.reduce((n, c) => n + c.months[i].amount, 0),
    incomplete: partial && date <= cutoff,
  }))
  const peak = Math.max(...months.map(m => m.amount), 1)
  const open = (card: AnalyzedCard) => setSelection({ account: card.account.id })
  const monthTitle = (date: Date) => date.getFullYear() + ' 年 ' + (date.getMonth() + 1) + ' 月消费'
  function resolveDetail(): Detail | null {
    if (!selection) return null
    if (selection === 'fees') return { title: '今年手续费及利息', items: fees }
    if ('account' in selection) {
      const card = cards.find(c => c.account.id === selection.account)
      return card?.statement ? { title: name(card), card, items: card.entries } : null
    }
    const month = months.find(m => monthKey(m.date) === selection.month)
    return month ? { title: monthTitle(month.date), items: month.items } : null
  }
  const detail = resolveDetail()
  const canSchedule = stats.due !== null && (!stats.undated || stats.scheduled.length > 0)
  const metrics = [
    ['当前总欠款', stats.debt], ['本期待还', stats.due],
    ['未来 7 天应还', canSchedule ? stats.week : null], ['未来 30 天应还', canSchedule ? stats.month : null],
  ] as const

  return <div className="space-y-3 tabular-nums sm:space-y-5">
    <Card className="p-3 sm:p-5">
      <div className="mb-2 flex items-center gap-2 sm:mb-4">
        <h2 className={heading}>还款总览 · {currency}</h2>
        <ReportHelp label="账单计算说明" text="普通卡待还为原账单减去出账后该卡的转入和收入，最低为零。账期内还款已计入原账单。还款日取下一次设置日期，未来 7 天和 30 天均含今天及截止日。总欠款仅加总负余额，不用其他卡的溢缴款抵扣。" />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {metrics.map(([label, value], i) => <div key={label} className={'rounded-xl p-2 sm:p-4 ' + (i === 1 ? 'bg-primary text-primary-foreground' : 'bg-muted/60')}>
          <p className="text-sm">{label}</p>
          <p className="mt-0.5 break-all text-lg font-bold sm:mt-2 sm:text-2xl">{money(value)}</p>
        </div>)}
      </div>
      {cards.some(c=>c.settings) && <p className={muted}>信用卡分期随账单结清，贷款按转入和收入合计匹配。</p>}
      {stats.missing > 0 && <p className="mt-2 text-sm text-expense">{stats.missing} 个账户应还未确定，已从应还汇总和日历排除。</p>}
      {stats.undated > 0 && <p className="text-sm text-expense">{stats.undated} 个待还账户缺少还款日，未计入近期应还和日历。</p>}
      {skipped > 0 && <p className="text-sm text-expense">消费和费用已排除 {skipped} 笔与卡片币种不一致的支出。</p>}
    </Card>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
      <section className="min-w-0 space-y-3">
        <div className="flex items-center justify-between gap-2"><h2 className={heading}>账户明细</h2>{sort.control}</div>
        <div className="grid gap-3 md:grid-cols-2">
          {[...cards].sort((a,b) => compareAccounts(a.account,b.account,sort.value,ranks)).map(source => {
            const c = displayCard(source)
            const a = c.account
            return <Card key={a.id} className="flex min-w-0 flex-col gap-3 p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15"><AccountBrand account={a} size={24}><CreditCard className="h-5 w-5" /></AccountBrand></span>
                <div className="min-w-0 flex-1">
                  <h3 className="break-words font-semibold">{name(c)}{a.hidden && '（隐藏）'}</h3>
                  <p className={muted}>{a.bank_name && a.bank_name + ' · '}{a.account_type==='loan' ? '贷款 · ' : c.settings?.mode!=='loan' && <>账单日 {a.billing_day ? a.billing_day + ' 日' : '未设置'} · </>}还款日 {a.payment_due_day ? a.payment_due_day + ' 日' : '未设置'}</p>
                </div>
                {ready && <button aria-label={name(c)+' 还款设置'} className="shrink-0 rounded-lg p-2 text-muted-foreground hover:bg-muted" onClick={()=>setManage(c)}><Settings2 className="h-4 w-4"/></button>}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><p className={muted}>{c.plan?.mixed?'App 账面欠款':'当前欠款'}</p><b className="break-all">{money(c.debt)}</b></div>
                <div><p className={muted}>{c.plan?.loanCycles?'本月待还':'本期待还'}</p><b className="break-all">{money(c.due)}</b></div>
              </div>
              {c.credit > 0 && <span className="text-sm text-income">{c.plan?.mixed?'App 账面余额 +':'溢缴款 '}{money(c.credit)}</span>}
              {a.account_type==='loan' ? (ready && !c.settings && <p className={muted}>请在还款设置中添加贷款计划。</p>) : c.usage === null ? <p className={muted}>未设信用额度</p> : <div>
                <div className={'flex flex-wrap justify-between gap-1 ' + muted}><span>额度 {money(a.credit_limit!)}</span><span>已用 {c.usage.toFixed(1)}%</span></div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className={'h-full rounded-full ' + (c.usage >= 100 ? 'bg-expense' : 'bg-primary')} style={{ width: Math.min(100, c.usage) + '%' }} /></div>
              </div>}
              {c.settings && !a.payment_due_day && <p className="text-xs text-expense">缺少还款日，暂按自然月匹配。请在还款设置中补填原还款日，核对进度并启用提醒。</p>}
              {c.settings && !c.plan && <p role="alert">币种已变更，请先核对原计划币种。</p>}
              {c.ordinary && c.ordinary.paid > 0 && <p className={muted}>
                原账单 {money(c.statement!.statementDue)} · <span className="text-income">{c.due ? '已还' : '已还清'} {money(c.ordinary.paid)}</span>
              </p>}
              {c.plan?.current.bill?.amount!=null && <div className="flex justify-between gap-2 text-sm">
                <span>账期普通净额</span><b className={c.plan.current.ordinary<0?'text-income':'text-expense'}>{money(c.plan.current.ordinary/100)}</b>
              </div>}
              {c.plan && c.plan.progress.length>0 && <PlanRows plan={c.plan} open={index=>{focus(index);setManage(c)}}/>}
              {c.plan && c.plan.due!==null && c.plan.current.total>0 && <p className={muted}>
                {c.plan.loanCycles?'本月应还':'本期'} {money(c.plan.current.total/100)} · <span className="text-income">{!c.plan.due?'已还清':c.plan.paid?'部分还款':'待还款'}{c.plan.paid>0 && ' '+money(c.plan.paid/100)}</span>
              </p>}
              {c.plan && c.plan.due===null && <p className={muted}>{c.plan.current.bill?.reason || (c.plan.current.incomplete?'流水不全或币种不符':'本期应还待核对')}，暂未汇总。</p>}
              {c.settings?.mode==='loan' ? <button className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-left text-sm hover:underline" onClick={()=>setLoanId(a.id)} disabled={!c.plan}>
                <span>{c.plan?.date?'还款日 '+day(c.plan.date):c.plan?.month??'计划不可用，请核对币种'}</span>
                <span className="flex items-center">还款明细<ChevronRight className="h-4 w-4"/></span>
              </button> : <>
              {c.plan?.pending.some(r=>r.month<c.plan!.month) && <p className={muted}>往期未结或流水不足，请核对。</p>}
              {a.account_type==='loan' ? null : c.statement ? <button className="mt-auto flex items-center justify-between border-t pt-3 text-sm hover:underline" onClick={() => open(c)}>
                <span>{formatCreditCycleRange(c.statement.cycle)}</span><span className="flex items-center">{c.plan?.mixed?'App 原账单':'账单明细'} <ChevronRight className="h-4 w-4" /></span>
              </button> : <p className="mt-auto border-t pt-3 text-sm text-muted-foreground">{c.reason}{c.settings?'，原账单明细不可用':'，暂无应还金额估算'}</p>}</>}
            </Card>
          })}
        </div>
      </section>
      <Card className="p-4">
        <h2 className={'flex items-center gap-2 ' + heading}><CalendarDays className="h-5 w-5" />还款日历</h2>
        {hasPlans && <PlanCalendar cards={cards} start={monthKey(now)} currency={currency}/>}
        <p className={'mt-1 ' + muted}>按下一次还款日排列，仅列有本期应还的账户</p>
        {!stats.scheduled.length && <p className="py-6 text-center text-sm">暂无可列出的还款计划</p>}
        {stats.scheduled.map(c => <button key={c.account.id} onClick={() => c.settings ? setManage(c) : open(c)} className="mt-3 flex w-full flex-wrap items-center justify-between gap-2 border-t pt-3 text-left text-sm hover:underline">
          <span><b>{day(c.date!)}</b> · {countdown(c.days!)}<span className={'mt-1 block ' + muted}><RecordIcon kind="credit" account={c.account} />{name(c)}</span></span>
          <strong>{money(c.due)}</strong>
        </button>)}
      </Card>
    </div>
    {!statementError && creditCards.length>0 && <Card className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={heading}>近 12 个月消费</h2>
        <select aria-label="消费和费用统计范围" className="max-w-full rounded-md border bg-background px-3 py-2 text-sm" value={cardId} onChange={e => setCardId(e.target.value)}>
          <option value="">全部 {currency} 信用卡</option>
          {creditCards.map(c => <option key={c.account.id} value={c.account.id}>{name(c)}</option>)}
        </select>
      </div>
      <p className={muted}>只统计支出，不含转账、还款和不计入统计的交易。点击月份查看金额及明细，本月尚未结束。</p>
      <div className="grid grid-cols-6 gap-x-2 gap-y-5 md:grid-cols-12">
        {months.map(m => {
          const title = monthTitle(m.date)
          return <button key={title} className="min-w-0 rounded-md text-center text-xs hover:bg-muted" disabled={!m.items.length}
            aria-label={title + ' ' + money(m.amount)} onClick={() => setSelection({ month: monthKey(m.date) })}>
            <span className="mx-auto flex h-24 max-w-8 items-end rounded bg-muted/50">
              <span className="w-full rounded bg-primary" style={{ height: (m.amount / peak * 100) + '%', minHeight: m.amount ? 3 : 0 }} />
            </span>
            <span className="mt-2 block">{m.date.getMonth() + 1}月</span>
            <span className="mt-1 block break-all text-expense">{m.incomplete && !m.items.length ? '—' : money(m.amount)}</span>
            {m.incomplete && <span>不完整</span>}
          </button>
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <h3 className="font-semibold">{now.getFullYear()} 年手续费及利息{partial && cutoff.getFullYear() === now.getFullYear() && '（部分）'}</h3>
        <Button variant="outline" disabled={!fees.length} onClick={() => setSelection('fees')}>
          {fees.length ? <>{fees.length} 笔 · <span className="text-expense">{money(fees.reduce((sum, tx) => sum + tx.amount, 0))}</span></> : '未识别到费用'}
        </Button>
      </div>
      <p className={muted}>仅按信用卡年费、分期手续费、取现手续费、信用卡利息等明确的支出分类识别，已包含在上方消费内。未单独记账或仅写在备注中的费用无法识别。</p>
    </Card>}
    {loan?.plan?.loanCycles && <LoanDetails card={displayCard(loan)} close={()=>setLoanId(null)}/>}
    {manage && ready && <PlanDialog card={manage} now={now} save={save} initialFocus={focusPlan} close={()=>{focus(null);setManage(null)}}/>}
    <Dialog open={!!detail} onOpenChange={visible => { if (!visible) setSelection(null) }}>
      <DialogContent className="flex max-h-[85dvh] max-w-2xl flex-col overflow-hidden">
        {detail && <Details detail={detail} currency={currency} />}
      </DialogContent>
    </Dialog>
  </div>
}

function newest(a: Tx, b: Tx) {
  return Date.parse(b.happened_at) - Date.parse(a.happened_at)
}

function Details({ detail, currency }: { detail: Detail; currency: string }) {
  const { card, items, title } = detail
  const s = card?.statement
  const [limit, setLimit] = useState(50)
  return <>
    <DialogHeader>
      <DialogTitle className="break-words pr-6">{card && <RecordIcon kind="credit" account={card.account} />}{title}</DialogTitle>
      <DialogDescription>{s ? formatCreditCycleRange(s.cycle) + (card?.settings?' · 原账单金额（未套用计划） ':' · 原账单 ') + money(s.statementDue)
        : <>支出合计 <span className="text-expense">{money(items.reduce((n, tx) => n + tx.amount, 0))}</span></>} {currency} · {items.length} 笔</DialogDescription>
    </DialogHeader>
    <div className="min-h-0 overflow-y-auto overscroll-contain">
      {s && <div className="mb-3 space-y-3 rounded-xl bg-muted/50 p-3 text-sm">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {([
            ['期初欠款', s.carryoverDebt, ''],
            ['期初溢缴', s.openingOverpayment, ''],
            ['消费', s.normalExpense, 'text-expense'],
            ['取现或转出', s.cashOutExpense, 'text-expense'],
            ['退款或收入', s.refund, 'text-income'],
            ['账期内还款', s.repayment, 'text-income'],
          ] as const).map(([label, amount, tone]) =>
            <div key={label}><p className={muted}>{label}</p><b className={tone}>{money(amount)}</b></div>)}
        </div>
        {card?.ordinary && <p className="text-sm">出账后已还 {money(card.ordinary.paid)} · 本期待还 <b>{money(card.due)}</b></p>}
        <p className={muted}>账单日当天计入{s.rule === 'current_cycle' ? '本期' : '下期'} · 未出账支出 <span className="text-expense">{money(s.unbilledExpense)}</span></p>
      </div>}
      {!items.length && <p className="py-4 text-center text-sm">本期没有交易，账单金额来自期初余额。</p>}
      {items.slice(0, limit).map(tx => <div className="flex items-center justify-between gap-3 border-b py-3 text-sm" key={tx.ledger_id + ':' + tx.id}>
        <div className="min-w-0">
          <p className="break-words"><RecordIcon kind={tx.tx_type} />{tx.note || tx.category_name || '未分类'}</p>
          <p className={muted}>{day(new Date(tx.happened_at))} · {tx.ledger_name} · {card ? entryKind(tx, card.account.id) : tx.account_name}</p>
        </div>
        <strong className={tx.tx_type === 'income' || (tx.tx_type === 'transfer' && card && tx.to_account_id === card.account.id)
          ? 'shrink-0 text-income' : 'shrink-0 text-expense'}>{money(tx.amount)}</strong>
      </div>)}
      {limit < items.length && <Button className="mt-3 w-full" variant="outline" onClick={() => setLimit(limit + 50)}>再显示 50 笔</Button>}
    </div>
  </>
}
