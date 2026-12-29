import { useMemo, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@beecount/ui'
import type { BenefitAccount, BenefitEntry, BenefitChange } from '@beecount/api-client'
import { DashboardHelp } from '../sean_dashboard/Help'
import { financeMoney } from '../sean_finance/format'
import { localDay } from './summary'
import { benefitHistory, benefitSeries, type History } from './history'

export type Draft = { account: BenefitAccount; action: BenefitChange['action']; entry?: BenefitEntry }
const ready = (a: BenefitAccount) => !a.blocked && a.balance === a.expected
const color = (v: number) => v > 0 ? 'text-income' : v < 0 ? 'text-expense' : ''
const cash = (n: number, code: string) => financeMoney(n / 100, code)
const selectStyle = 'min-w-0 rounded-md border bg-background p-2 text-xs'
const panel = 'min-w-0 space-y-3 rounded-xl border bg-card p-3 md:p-4'

function Figures({ values, code }: { values: [string, number, number?][]; code: string }) {
  return <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
    {values.map(([label, n, sign]) => <div key={label}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={'mt-1 break-all font-semibold tabular-nums md:text-lg ' + color(sign ?? 0)}>{cash(n, code)}</dd>
    </div>)}
  </dl>
}

function Trends({ rows, month }: { rows: History[]; month: string }) {
  const [range, setRange] = useState(6)
  const [flow, setFlow] = useState(false)
  const palette = ['#0d9488', '#3b82f6', '#d97706', '#8b5cf6', '#e11d48', '#0891b2']
  return <section className={panel}>
    <div className="flex flex-wrap items-center justify-between gap-1">
      <div className="flex items-center">
        <h2 className="font-semibold">保障趋势</h2>
        <DashboardHelp title="保障趋势说明" text="本月取当前余额。历史余额按期初和已登记流水回算，首笔流水前或账户待核对时不推算。变动包含已核对的外部差额，减少按正数展示。保险以现金价值为准。" />
      </div>
      <div className="flex items-center gap-1">
        {['余额', '变动'].map((name, i) => <Button key={name} size="sm" className="px-2 text-xs"
          aria-pressed={flow === !!i} variant={flow === !!i ? 'default' : 'outline'} onClick={() => setFlow(!!i)}>{name}</Button>)}
        <select aria-label="趋势时间" className={selectStyle} value={range} onChange={e => setRange(Number(e.target.value))}>
          {[3, 6, 12, -1, 0].map(n => <option key={n} value={n}>{n > 0 ? '近' + n + '个月' : n ? '今年' : '全部'}</option>)}
        </select>
      </div>
    </div>
    {[...new Set(rows.map(r => r.account.currency))].map(code => {
      const group = rows.filter(r => r.account.currency === code)
      const series = benefitSeries(group, month, range)
      if (!group.some(r => r.first)) return <p key={code} className="text-xs text-muted-foreground">{code} · 暂无流水，登记后可查看变化趋势。</p>
      return <div key={code}>
        <p className="text-xs text-muted-foreground">{code} · {flow ? '登记流水' : '月末余额推算'}</p>
        <div className="h-60 overflow-hidden text-xs">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series}>
              <CartesianGrid vertical={false} strokeOpacity={0.25} />
              <XAxis dataKey="month" fontSize={11} minTickGap={15} />
              <YAxis width={54} fontSize={11} tickFormatter={v => Math.abs(v) >= 10000 ? +(v / 10000).toFixed(1) + '万' : String(v)} />
              <Tooltip formatter={v => financeMoney(Number(v), code)} contentStyle={{ background: 'hsl(var(--card))' }} />
              <Legend />
              {flow ? ['up', 'down', 'net'].map((k, i) => <Line key={k} dataKey={k} name={['增加', '减少', '净增长'][i]}
                stroke={palette[i]} strokeWidth={2} isAnimationActive={false} />)
                : group.map(({ account: a }, i) => <Line key={a.id} dataKey={'balances[' + i + ']'} name={a.name}
                  stroke={palette[i % palette.length]} strokeWidth={2} isAnimationActive={false} />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    })}
  </section>
}

type Controls = { disabled: boolean; edit: (draft: Draft) => void }

function Entries({ rows, edit, disabled }: Controls & { rows: History[] }) {
  const [month, setMonth] = useState('')
  const [kind, setKind] = useState('')
  const [page, setPage] = useState(1)
  const entries = useMemo(() => rows.flatMap(r => r.entries).sort((a, b) => b.entry.day.localeCompare(a.entry.day)), [rows])
  const filtered = entries.filter(({ entry: e }) => e.day.startsWith(month) &&
    (!kind || (kind === 'external' ? e.kind === kind : kind === 'up' ? e.cents > 0 : e.cents < 0)))
  const pages = Math.max(1, Math.ceil(filtered.length / 15))
  const current = Math.min(page, pages)
  return <section className={panel}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">权益流水 · {filtered.length} 笔</h2>
      <div className="flex gap-2">
        <select className={selectStyle} aria-label="流水月份" value={month} onChange={e => { setMonth(e.target.value); setPage(1) }}>
          <option value="">全部月份</option>
          {[...new Set(entries.map(r => r.entry.day.slice(0, 7)))].map(m => <option key={m}>{m}</option>)}
        </select>
        <select className={selectStyle} aria-label="变动类型" value={kind} onChange={e => { setKind(e.target.value); setPage(1) }}>
          <option value="">全部类型</option><option value="up">增加</option><option value="down">减少</option><option value="external">外部核对</option>
        </select>
      </div>
    </div>
    {!filtered.length ? <p className="py-3 text-center text-muted-foreground">{entries.length ? '暂无匹配流水' : '暂无流水，可从下一笔变动开始记录。'}</p> :
      <table className="block w-full md:table">
        <thead className="hidden bg-muted/50 text-left text-xs text-muted-foreground md:table-header-group">
          <tr>{['日期', '保障账户', '变动类型', '变动金额', '变动后余额', '备注', '操作'].map((s, i) =>
            <th key={s} className={'p-2 font-medium ' + ([3, 4, 6].includes(i) ? 'text-right' : '')}>{s}</th>)}</tr>
        </thead>
        <tbody className="block divide-y md:table-row-group">
          {filtered.slice((current - 1) * 15, current * 15).map(({ account, entry, balance }) =>
            <tr key={entry.id} className="grid grid-cols-2 items-center gap-1 break-all py-3 md:table-row md:[&>td]:p-2">
              <td className="col-start-1 row-start-2 text-xs text-muted-foreground md:whitespace-nowrap">{entry.day}</td>
              <td className="col-start-1 row-start-1 font-medium">{account.name} <small>{account.currency}</small></td>
              <td>{entry.label}</td>
              <td className={'col-start-2 row-start-1 text-right font-semibold tabular-nums ' + color(entry.cents)}>
                {entry.cents > 0 ? '+' : ''}{cash(entry.cents, account.currency)}</td>
              <td className="col-start-2 row-start-2 text-right tabular-nums max-md:text-xs">
                <span className="md:hidden">余额 </span>{cash(balance, account.currency)}</td>
              <td className="col-span-2 text-xs text-muted-foreground md:max-w-60">{entry.note}</td>
              <td className="col-start-2 row-start-3 text-right">
                {entry.kind === 'manual' ? <div className="flex justify-end gap-3">
                  <button className="py-1 disabled:opacity-40" disabled={disabled || !ready(account)} onClick={() => edit({ account, entry, action: 'edit' })}>编辑</button>
                  <button className="py-1 text-destructive disabled:opacity-40" disabled={disabled || !ready(account)} onClick={() => edit({ account, entry, action: 'delete' })}>删除</button>
                </div> : <span className="text-xs text-muted-foreground">已核对</span>}
              </td>
            </tr>)}
        </tbody>
      </table>}
    {pages > 1 && <div className="flex items-center justify-center gap-3">
      <Button size="sm" variant="outline" disabled={current === 1} onClick={() => setPage(current - 1)}>上一页</Button>
      {current} / {pages}
      <Button size="sm" variant="outline" disabled={current === pages} onClick={() => setPage(current + 1)}>下一页</Button>
    </div>}
  </section>
}

export function BenefitReport({ accounts, edit, disabled, clearNotice }: Controls & { accounts: BenefitAccount[]; clearNotice: () => void }) {
  const [selected, select] = useState('')
  const [expanded, expand] = useState(false)
  const [choosing, choose] = useState(false)
  const month = localDay().slice(0, 7)
  const all = useMemo(() => accounts.map(a => benefitHistory(a, month)), [accounts, month])
  const active = all.find(r => r.account.id === selected)
  const visible = useMemo(() => active ? [active] : all, [active, all])
  const list = expanded ? all : all.filter((r, i) => i < 4 || r === active)
  const pick = (id: string) => { select(id); clearNotice() }
  const add = () => {
    const account = active?.account ?? (accounts.length === 1 ? accounts[0] : null)
    if (account) edit({ account, action: 'create' })
    else choose(true)
  }
  return <>
    {[...new Set(accounts.map(a => a.currency))].map(code => {
      const group = all.filter(r => r.account.currency === code)
      const up = group.reduce((n, r) => n + r.up, 0), down = group.reduce((n, r) => n + r.down, 0)
      const annual = group.reduce((n, r) => n + r.annual, 0)
      return <section key={code} className={panel}>
        <div className="flex items-center gap-1">
          <h2 className="font-semibold">全部保障账户 · {code}</h2>
          <DashboardHelp title="保障概览说明" text="总额取全部保障账户当前余额。月度和年度变动按登记日统计，包含已核对的外部变动。保险统计现金价值，不代表保额或累计保费。" />
        </div>
        <Figures code={code} values={[
          ['保障总额', group.reduce((n, r) => n + r.account.balance, 0)], ['本月增加', up, up], ['本月减少', down, -down],
          ['本月净增长', up - down, up - down], ['今年累计增加', annual, annual],
        ]} />
      </section>
    })}
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button size="sm" variant={active ? 'outline' : 'default'} aria-pressed={!active} onClick={() => pick('')}>全部账户 · {accounts.length}</Button>
        <Button size="sm" disabled={disabled || !(active ? ready(active.account) : accounts.some(ready))} onClick={add}>＋ 新增流水</Button>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {list.map(({ account: a, up, down }) => <button key={a.id} aria-pressed={a.id === selected} onClick={() => pick(a.id)}
          className="min-w-0 space-y-1 break-all rounded-xl border bg-card p-3 text-left hover:border-primary/60 aria-pressed:border-primary aria-pressed:bg-primary/5">
          <span className="block font-medium">{a.name} · {a.currency}</span>
          <strong className="block tabular-nums md:text-lg">{cash(a.balance, a.currency)}</strong>
          <span className={'text-xs ' + color(up - down)}>本月 {up > down ? '+' : ''}{cash(up - down, a.currency)}</span>
          {!ready(a) && <span className="block text-xs text-expense">待核对</span>}
        </button>)}
      </div>
      {all.length > 4 && <Button variant="ghost" size="sm" onClick={() => expand(!expanded)}>{expanded ? '收起账户' : '展开全部账户'}</Button>}
    </section>
    {active && <section className={panel}>
      <div className="flex items-center">
        <h2 className="break-all font-semibold">{active.account.name} · {active.account.currency}</h2>
        <DashboardHelp title="账户余额说明" text="首次录入以现有余额为起点，请勿重复补录已包含的金额。补记历史流水也会改变当前余额。保险按现金价值记账，其他账户记录实际划入与支取。" />
      </div>
      <Figures code={active.account.currency} values={[
        ['当前余额', active.account.balance], ['期初余额', active.account.opening], ['累计增加', active.increase, active.increase],
        ['累计减少', active.decrease, -active.decrease], ['累计净变动', active.increase - active.decrease, active.increase - active.decrease],
      ]} />
    </section>}
    {visible.filter(r => !ready(r.account)).map(({ account: a }) => <div key={a.id} role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
      <p className="break-all text-expense">{a.name} · {a.blocked || '官方余额已变化。流水推算 ' + cash(a.expected, a.currency) + '，差额 ' + cash(a.balance - a.expected, a.currency)}</p>
      {!a.blocked && <Button size="sm" variant="outline" disabled={disabled} onClick={() => edit({ account: a, action: 'reconcile' })}>核对外部变动</Button>}
    </div>)}
    <Trends rows={visible} month={month} />
    <Entries key={active?.account.id ?? ''} rows={visible} edit={edit} disabled={disabled} />
    <Dialog open={choosing} onOpenChange={choose}>
      <DialogContent className="max-h-[80dvh] overflow-y-auto">
        <DialogTitle>新增流水</DialogTitle><DialogDescription>选择保障账户</DialogDescription>
        {accounts.map(a => <Button key={a.id} variant="outline" disabled={disabled || !ready(a)}
          className="h-auto whitespace-normal break-all" onClick={() => { choose(false); edit({ account: a, action: 'create' }) }}>
          {a.name} · {a.currency}{!ready(a) && '（待核对）'}
        </Button>)}
      </DialogContent>
    </Dialog>
  </>
}
