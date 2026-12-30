import { RecordIcon } from '../sean_shared/RecordIcon'
import { useState, type ReactNode } from 'react'
import type { SeanTermAccount } from '@beecount/api-client'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@beecount/ui'
import { ReportHelp } from '../../lib/ReportHelp'
import { financeMoney as money } from '../sean_finance/format'
import { availablePrincipal } from './calculations'
import { accountRows, maturityRows, share, type Month } from './summaryRows'

type Row = {
  id: string; title: ReactNode; fields: ReactNode[]; hint?: string; current?: boolean; open?: () => void
}

function Summary({ name, columns, rows, totals, empty }: {
  name: string; columns: string[]; rows: Row[]; totals: Row[]; empty: string
}) {
  if (!rows.length) return <p className="py-4 text-sm text-muted-foreground">{empty}</p>
  function render(row: Row, total = false) {
    return <tr key={row.id} onClick={row.open}
      className={'grid grid-cols-2 gap-3 rounded-xl border p-3 lg:table-row lg:border-0 ' +
        (total ? 'bg-muted/60 font-semibold' : row.current ? 'bg-primary/10' : 'bg-card hover:bg-muted/40') +
        (row.open ? ' cursor-pointer' : '')}>
      <th scope="row" className="col-span-2 min-w-0 text-left font-medium [overflow-wrap:anywhere] lg:px-4 lg:py-3">
        {row.open ? <button type="button" className="font-semibold hover:underline" onClick={e => {
          e.stopPropagation()
          row.open?.()
        }}><RecordIcon kind="month" />{row.title} <span aria-hidden="true" className="text-muted-foreground">›</span></button> : row.title}
        {row.current && <small className="ml-2 rounded bg-primary/20 px-1.5 py-0.5">本月</small>}
        {row.hint && <span className="mt-1 block text-xs text-destructive">{row.hint}</span>}
      </th>
      {row.fields.map((value, i) => <td key={columns[i + 1]}
        className={'min-w-0 text-left [overflow-wrap:anywhere] lg:px-3 lg:py-3 lg:text-right lg:last:pr-4 ' +
          (i === row.fields.length - 1 && i % 2 === 0 ? 'col-span-2' : '')}>
        <span className="mb-0.5 block text-xs font-normal text-muted-foreground lg:hidden">{columns[i + 1]}</span>
        {value}
      </td>)}
    </tr>
  }
  return <div className="lg:overflow-hidden lg:rounded-xl lg:border">
    <table aria-label={name} className="block w-full text-sm tabular-nums lg:table">
      <thead className="sr-only bg-muted/60 text-xs text-muted-foreground lg:not-sr-only lg:table-header-group">
        <tr>{columns.map((label, i) => <th scope="col" key={label}
          className={'whitespace-nowrap px-3 py-3 font-medium first:pl-4 last:pr-4 ' + (i ? 'text-right' : 'text-left')}>{label}</th>)}</tr>
      </thead>
      <tbody className="grid gap-3 lg:table-row-group lg:divide-y">{rows.map(r => render(r))}</tbody>
      <tfoot className="mt-3 grid gap-3 lg:table-footer-group lg:divide-y lg:border-t">{totals.map(r => render(r, true))}</tfoot>
    </table>
  </div>
}

const signed = (n: number, currency: string) =>
  <span className={n < 0 ? 'text-destructive' : ''}>{money(n, currency)}</span>

export function AccountSplit({ accounts, bank }: { accounts: SeanTermAccount[]; bank: string }) {
  const [only, setOnly] = useState(false)
  const { rows, totals } = accountRows(accounts, bank, only)
  function format(a: typeof totals[number], id: string, title: ReactNode): Row {
    function portion(value: number | null) {
      const pending = a.cash_balance == null || value == null
      return <>
        {pending ? <span className="text-destructive">币种待核对</span> : signed(value, a.currency)}
        <span className={'mt-0.5 block text-xs font-normal ' +
          (!pending && value < 0 ? 'text-destructive' : 'text-muted-foreground')}>
          占比 {pending ? '—' : share(value, a.balance)}
        </span>
      </>
    }
    return { id, title, fields: [
      a.currency, signed(a.balance, a.currency), portion(a.term_principal), portion(a.cash_balance),
    ] }
  }
  return <Card>
    <CardHeader>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>银行账户拆分 <ReportHelp label="账户拆分说明" text="参考活期＝账户总额－存续定期本金。已到期未处理的存单仍占用本金，预计利息不计入余额。合计按当前显示账户分币种计算。" /></CardTitle>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={only}
          onChange={e => setOnly(e.target.checked)} />仅显示有定期的账户</label>
      </div>
      <CardDescription>包含账户所有标签的存续本金。定期和参考活期占比均以账户总额为基数。总额非正或币种待核对时不计算。</CardDescription>
    </CardHeader>
    <CardContent>
      <Summary name="银行账户拆分" columns={['银行账户', '币种', '账户总额', '其中定期', '参考活期']}
        rows={rows.map(a => format(a, a.id, <><RecordIcon kind="account" account={{ ...a, account_type: 'bank_card' }} />{a.name}</>))} totals={totals.map(a => format(a, a.currency, '合计'))}
        empty={accounts.length ? '当前筛选没有符合条件的账户。' : '没有可选银行储蓄账户，请在原账户设置中维护银行信息。'} />
    </CardContent>
  </Card>
}

export function MaturityTable({ months, currency, current, onSelect }: {
  months: Month[]; currency: string; current: string; onSelect: (month: Month) => void
}) {
  const [all, setAll] = useState(false)
  const { rows, total } = maturityRows(months, all)
  function format(title: string, m: typeof total): Row {
    return {
      id: title, title, current: title === current,
      hint: [m.unconfirmed && m.unconfirmed + ' 张利息待确认', m.review && m.review + ' 张需核对'].filter(Boolean).join(' · '),
      fields: [m.count + ' 张', money(m.principal, currency),
        m.unconfirmed ? '待确认' : money(m.interest, currency),
        m.unconfirmed ? '待确认' : money(availablePrincipal(m.principal, m.interest), currency)],
    }
  }
  return <div className="space-y-3">
    <div className="flex justify-end text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />显示全部月份</label>
    </div>
    <Summary name="未来 12 个月到期分析" columns={['到期月份', '存单数量', '到期本金', '预计利息', '预计本息']}
      rows={rows.map(m => ({ ...format(m.month, { ...m, count: m.items.length }), open: () => onSelect(m) }))}
      totals={[format('合计', total)]} empty="未来 12 个月没有到期存单。" />
  </div>
}
