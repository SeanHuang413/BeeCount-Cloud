import { DashboardHelp } from '../sean_dashboard/Help'
import { useMemo, useState } from 'react'
import { CalendarDays, ChevronRight, CreditCard } from 'lucide-react'
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@beecount/ui'
import type { WorkspaceTransaction as Tx } from '@beecount/api-client'
import { ReportHelp } from '../../lib/ReportHelp'
import { formatCreditCycleRange } from '../../lib/creditCardStatement'
import { analyzeCards, entryKind, summarize, type AnalyzedCard, type CardData } from './analysis'

const number = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const money = (value: number | null) => value === null ? '—' : number.format(value)
const day = (d: Date) => d.toLocaleDateString('zh-CN')
const name = (c: AnalyzedCard) => c.account.name + (c.account.card_last_four ? ' · ' + c.account.card_last_four : '')
const countdown = (days: number) => days === 0 ? '今天' : days + ' 天后'
const muted = 'text-xs text-muted-foreground'
const heading = 'text-lg font-semibold tracking-tight'
type Detail = { title: string; items: Tx[]; card?: AnalyzedCard }

export function SeanCreditCardsPanel(data: CardData) {
  const { accounts, rows, total, now, from } = data
  const cards = useMemo(() => analyzeCards({ accounts, rows, total, now, from }), [accounts, rows, total, now, from])
  const groups = new Map<string, AnalyzedCard[]>()
  for (const c of cards) {
    const key = c.currency || '币种未设 · ' + c.account.id
    const group = groups.get(key) ?? []
    group.push(c)
    groups.set(key, group)
  }
  const [choice, setChoice] = useState('')
  const selected = groups.has(choice) ? choice : [...groups.keys()][0]
  const partial = rows.length < total
  const oldest = partial && rows.length ? new Date(rows[rows.length - 1].happened_at) : from
  const labels = Array.from(groups, ([key, list]) => ({
    key, text: (list[0].currency || name(list[0]) + '（币种未设）') + ' · ' + list.length + ' 张',
  }))
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-2">
        {labels.map(({ key, text }) => <Button key={key} size="sm" variant={key === selected ? 'default' : 'outline'}
          aria-pressed={key === selected} onClick={() => setChoice(key)}>{text}</Button>)}
      </div>
      <DashboardHelp title="工作区流水" text={`${day(oldest)} 至今，已读取 ${rows.length} / ${total} 笔。更新于 ${now.toLocaleTimeString('zh-CN')}。`}/>
    </div>
    {partial && <p role="alert" className="text-sm text-expense">流水读取不全（上限 10,000 笔）。消费和费用仅含已读记录，缺失月份不按零计算，账期不完整的卡不计入应还。</p>}
    {selected && <Center key={selected + now.getTime()} cards={groups.get(selected)!} now={now} cutoff={oldest} partial={partial} />}
  </div>
}

function Center({ cards, now, cutoff, partial }: {
  cards: AnalyzedCard[]; now: Date; cutoff: Date; partial: boolean
}) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [cardId, setCardId] = useState('')
  const stats = summarize(cards)
  const currency = cards[0].currency || '账户原币'
  const skipped = cards.reduce((n, c) => n + c.skipped, 0)
  const selected = cardId ? cards.filter(c => c.account.id === cardId) : cards
  const fees = selected.flatMap(c => c.fees).sort(newest)
  const months = cards[0].months.map(({ date }, i) => ({
    date,
    items: selected.flatMap(c => c.months[i].items).sort(newest),
    amount: selected.reduce((n, c) => n + c.months[i].amount, 0),
    incomplete: partial && date <= cutoff,
  }))
  const peak = Math.max(...months.map(m => m.amount), 1)
  const open = (card: AnalyzedCard) => setDetail({ title: name(card), card, items: card.entries })
  const canSchedule = stats.due !== null && (!stats.undated || stats.scheduled.length > 0)
  const metrics = [
    ['当前总欠款', stats.debt], ['本期账单应还', stats.due],
    ['未来 7 天应还', canSchedule ? stats.week : null], ['未来 30 天应还', canSchedule ? stats.month : null],
  ] as const

  return <div className="space-y-5 tabular-nums">
    <Card className="p-4 sm:p-5">
      <div className="mb-4 flex items-center gap-2">
        <h2 className={heading}>还款总览 · {currency}</h2>
        <ReportHelp label="账单计算说明" text="沿用官方 Web 账单口径。期初欠款加消费和转出，再减账期内退款、收入和还款。还款日取下一次设置日期，未来 7 天和 30 天均含今天及截止日。总欠款仅加总负余额，不用其他卡的溢缴款抵扣。" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metrics.map(([label, value], i) => <div key={label} className={'rounded-xl p-3 sm:p-4 ' + (i === 1 ? 'bg-primary text-primary-foreground' : 'bg-muted/60')}>
          <p className="text-sm">{label}</p>
          <p className="mt-2 break-all text-lg font-bold sm:text-2xl">{money(value)}</p>
        </div>)}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">账单金额按出账时计算，出账后的还款可能尚未扣除。请按银行账单核对实际待还额。</p>
      {stats.missing > 0 && <p className="mt-2 text-sm text-expense">{stats.missing} 张卡无法计算账单，已从应还汇总和日历排除。</p>}
      {stats.undated > 0 && <p className="text-sm text-expense">{stats.undated} 张有应还金额的卡缺少还款日，未计入近期应还和日历。</p>}
      {skipped > 0 && <p className="text-sm text-expense">消费和费用已排除 {skipped} 笔与卡片币种不一致的支出。</p>}
    </Card>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
      <section className="min-w-0 space-y-3">
        <h2 className={heading}>多卡对比</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {cards.map(c => {
            const a = c.account
            return <Card key={a.id} className="flex min-w-0 flex-col gap-3 p-4">
              <div className="flex items-center gap-3">
                <span className="rounded-xl bg-primary/15 p-2"><CreditCard className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <h3 className="break-words font-semibold">{name(c)}{a.hidden && '（隐藏）'}</h3>
                  <p className={muted}>{a.bank_name && a.bank_name + ' · '}账单日 {a.billing_day ? a.billing_day + ' 日' : '未设置'} · 还款日 {a.payment_due_day ? a.payment_due_day + ' 日' : '未设置'}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><p className={muted}>当前欠款</p><b className="break-all">{money(c.debt)}</b></div>
                <div><p className={muted}>本期应还</p><b className="break-all">{money(c.due)}</b></div>
              </div>
              {c.credit > 0 && <span className="text-sm text-income">溢缴款 {money(c.credit)}</span>}
              {c.usage === null ? <p className={muted}>未设信用额度</p> : <div>
                <div className={'flex flex-wrap justify-between gap-1 ' + muted}><span>额度 {money(a.credit_limit!)}</span><span>已用 {c.usage.toFixed(1)}%</span></div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className={'h-full rounded-full ' + (c.usage >= 100 ? 'bg-expense' : 'bg-primary')} style={{ width: Math.min(100, c.usage) + '%' }} /></div>
              </div>}
              {c.statement ? <button className="mt-auto flex items-center justify-between border-t pt-3 text-sm hover:underline" onClick={() => open(c)}>
                <span>{formatCreditCycleRange(c.statement.cycle)}</span><span className="flex items-center">账单明细 <ChevronRight className="h-4 w-4" /></span>
              </button> : <p className="mt-auto border-t pt-3 text-sm text-muted-foreground">{c.reason}，暂无应还金额估算</p>}
            </Card>
          })}
        </div>
      </section>
      <Card className="p-4">
        <h2 className={'flex items-center gap-2 ' + heading}><CalendarDays className="h-5 w-5" />还款日历</h2>
        <p className={'mt-1 ' + muted}>按下一次还款日排列，仅列有本期应还的卡</p>
        {!stats.scheduled.length && <p className="py-6 text-center text-sm">暂无可列出的还款计划</p>}
        {stats.scheduled.map(c => <button key={c.account.id} onClick={() => open(c)} className="mt-3 flex w-full flex-wrap items-center justify-between gap-2 border-t pt-3 text-left text-sm hover:underline">
          <span><b>{day(c.statement!.cycle.dueDate!)}</b> · {countdown(c.days!)}<span className={'mt-1 block ' + muted}>{name(c)}</span></span>
          <strong>{money(c.due)}</strong>
        </button>)}
      </Card>
    </div>
    <Card className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={heading}>近 12 个月消费</h2>
        <select aria-label="消费和费用统计范围" className="max-w-full rounded-md border bg-background px-3 py-2 text-sm" value={cardId} onChange={e => setCardId(e.target.value)}>
          <option value="">全部 {currency} 信用卡</option>
          {cards.map(c => <option key={c.account.id} value={c.account.id}>{name(c)}</option>)}
        </select>
      </div>
      <p className={muted}>只统计支出，不含转账、还款和不计入统计的交易。点击月份查看金额及明细，本月尚未结束。</p>
      <div className="grid grid-cols-6 gap-x-2 gap-y-5 md:grid-cols-12">
        {months.map(m => {
          const title = m.date.getFullYear() + ' 年 ' + (m.date.getMonth() + 1) + ' 月消费'
          return <button key={title} className="min-w-0 rounded-md text-center text-xs hover:bg-muted" disabled={!m.items.length}
            aria-label={title + ' ' + money(m.amount)} onClick={() => setDetail({ title, items: m.items })}>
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
        <Button variant="outline" disabled={!fees.length} onClick={() => setDetail({ title: '今年手续费及利息', items: fees })}>
          {fees.length ? fees.length + ' 笔 · ' + money(fees.reduce((sum, tx) => sum + tx.amount, 0)) : '未识别到费用'}
        </Button>
      </div>
      <p className={muted}>仅按信用卡年费、分期手续费、取现手续费、信用卡利息等明确的支出分类识别，已包含在上方消费内。未单独记账或仅写在备注中的费用无法识别。</p>
    </Card>
    <Dialog open={!!detail} onOpenChange={visible => { if (!visible) setDetail(null) }}>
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
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{s ? formatCreditCycleRange(s.cycle) + ' · 本期应还 ' + money(s.statementDue)
        : '支出合计 ' + money(items.reduce((n, tx) => n + tx.amount, 0))} {currency} · {items.length} 笔</DialogDescription>
    </DialogHeader>
    <div className="min-h-0 overflow-y-auto overscroll-contain">
      {s && <div className="mb-3 space-y-3 rounded-xl bg-muted/50 p-3 text-sm">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Object.entries({ 期初欠款: s.carryoverDebt, 期初溢缴: s.openingOverpayment, 消费: s.normalExpense,
            取现或转出: s.cashOutExpense, 退款或收入: s.refund, 账期内还款: s.repayment }).map(([label, amount]) =>
            <div key={label}><p className={muted}>{label}</p><b>{money(amount)}</b></div>)}
        </div>
        <p className={muted}>账单日当天计入{s.rule === 'current_cycle' ? '本期' : '下期'} · 未出账支出 {money(s.unbilledExpense)}</p>
      </div>}
      {!items.length && <p className="py-4 text-center text-sm">本期没有交易，账单金额来自期初余额。</p>}
      {items.slice(0, limit).map(tx => <div className="flex items-center justify-between gap-3 border-b py-3 text-sm" key={tx.ledger_id + ':' + tx.id}>
        <div className="min-w-0">
          <p className="break-words">{tx.note || tx.category_name || '未分类'}</p>
          <p className={muted}>{day(new Date(tx.happened_at))} · {tx.ledger_name} · {card ? entryKind(tx, card.account.id) : tx.account_name}</p>
        </div>
        <strong className="shrink-0">{money(tx.amount)}</strong>
      </div>)}
      {limit < items.length && <Button className="mt-3 w-full" variant="outline" onClick={() => setLimit(limit + 50)}>再显示 50 笔</Button>}
    </div>
  </>
}
