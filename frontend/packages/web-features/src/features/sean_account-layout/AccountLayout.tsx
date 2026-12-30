import { useState, type ReactNode } from 'react'
import { ChevronDown, Ellipsis, LayoutGrid, List, Search } from 'lucide-react'
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  Input, useLocale, useT } from '@beecount/ui'
import { AccountBrand } from '../../components/AccountBrand'
import { Amount } from '../../components/Amount'
import { accountBalance, isCountedInTotal } from '../../lib/assetAggregation'
import { TypeIcon } from '../AccountTypeIcon'
import { PaymentDetails } from './PaymentDetails'
import type { MobileStyleAssetsProps } from '../AccountsPanel'

const labels = {
  'zh-CN': ['列表', '卡片', '搜索账户、卡尾号或币种', '没有匹配的在用账户', '更多操作', '资产负债率'],
  'zh-TW': ['列表', '卡片', '搜尋帳戶、卡尾號或幣別', '沒有符合的使用中帳戶', '更多操作', '資產負債率'],
  en: ['List', 'Cards', 'Account, last four or currency', 'No matching active accounts', 'Actions', 'Debt ratio'],
  it: ['Elenco', 'Carte', 'Conto, ultime cifre o valuta', 'Nessun conto attivo trovato', 'Azioni', 'Rapporto debiti/attività'],
}

function usePreference(key: string, initial: boolean) {
  const [value, set] = useState(() => {
    try {
      const saved = localStorage.getItem(key)
      return saved === null ? initial : saved === '1'
    } catch { return initial }
  })
  return [value, (next: boolean) => {
    set(next)
    try { localStorage.setItem(key, next ? '1' : '0') } catch { /* session only */ }
  }] as const
}

export function useAssetChart() {
  return usePreference('sean.accounts.chartOpen', false)
}

export function DebtRatio({ assets, liabilities }: { assets: number; liabilities: number }) {
  const { locale } = useLocale()
  return <div className="text-right sm:text-left">
    <div className="text-xs text-muted-foreground">{labels[locale][5]}</div>
    <div className="mt-1 font-semibold tabular-nums">
      {assets > 0 ? (Math.abs(liabilities) / assets).toLocaleString(locale, {
        style: 'percent', maximumFractionDigits: 1,
      }) : '—'}
    </div>
  </div>
}

type Props = MobileStyleAssetsProps & {
  children: ReactNode
  sections: readonly { id: string; labelKey: string; types: readonly string[] }[]
  collapsed: Set<string>
  toggle: (type: string) => void
}

export function AccountLayout({ sections, children, listGroups, canManage, onEdit, onCreate,
  onDelete, onAdjustBalance, onClickAccount, collapsed, toggle, creditStatements }: Props) {
  const t = useT()
  const { locale } = useLocale()
  const [list, cards, search, empty, actions] = labels[locale]
  const [compact, setCompact] = usePreference('sean.accounts.list', true)
  const [input, setInput] = useState('')
  const query = input.trim().toLowerCase()
  const groups = query ? listGroups.map(group => ({
    ...group,
    rows: group.rows.filter(row => [row.name, row.bank_name, row.card_last_four,
      row.currency || 'CNY', group.label].some(s => s?.toLowerCase().includes(query))),
  })).filter(group => group.rows.length) : listGroups

  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      {compact && <label className="relative order-last w-full sm:order-first sm:w-auto sm:max-w-sm sm:flex-1">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" aria-label={search} placeholder={search} className="h-9 pl-9"
          value={input} onChange={e => setInput(e.target.value)} />
      </label>}
      <div className="flex rounded-lg bg-muted p-1 sm:ml-auto">
        {[list, cards].map((label, i) => {
          const Icon = i ? LayoutGrid : List
          return <button key={label} type="button" aria-pressed={compact === !i}
            onClick={() => setCompact(!i)}
            className="flex items-center gap-1 rounded-md px-2 py-2 text-xs text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm">
            <Icon size={15} />{label}
          </button>
        })}
      </div>
      {onCreate && <Button size="sm" disabled={!canManage} onClick={onCreate}>{t('accounts.button.create')}</Button>}
    </div>
    {!compact ? children : !groups.length ? <p role="status" className="p-4 text-center text-sm text-muted-foreground">{empty}</p> :
      sections.map(section => {
        const members = groups.filter(g => section.types.includes(g.type))
        if (!members.length) return null
        return <section key={section.id} className="pt-1 sm:pt-2">
          <h3 className="mb-2.5 px-1 text-sm font-semibold text-muted-foreground">
            {t(section.labelKey)} · {members.reduce((n, g) => n + g.rows.length, 0)}
          </h3>
          <div className="divide-y overflow-hidden rounded-xl border bg-card">
            {members.map(group => {
              const open = !!query || !collapsed.has(group.type)
              return <div key={group.type}>
                <button type="button" aria-expanded={open} disabled={!!query}
                  onClick={() => toggle(group.type)}
                  className="flex min-h-12 w-full flex-wrap items-center gap-2 bg-muted/50 px-3 py-2 text-sm hover:bg-muted sm:px-5">
                  <ChevronDown size={14} className={open ? '' : '-rotate-90'} />
                  <span className="font-semibold">{group.label}</span>
                  <span className="text-muted-foreground">{group.rows.length}</span>
                  {!query && <span className="ml-auto flex flex-wrap items-center justify-end gap-x-2">
                    {group.isLiability && t('accounts.totalOwed')}
                    {group.subtotals.map(s => <span key={s.currency}>{s.currency} <Amount
                      value={group.isLiability ? Math.abs(s.value) : s.value}
                      currency={s.currency} tone={group.isLiability ? 'negative' : 'default'} bold size="md" /></span>)}
                  </span>}
                </button>
                {open && <div className="divide-y divide-border/60">
                  {group.rows.map(row => {
                    const currency = row.currency || 'CNY'
                    const count = 'tx_count' in row && typeof row.tx_count === 'number' ? row.tx_count : null
                    const balance = accountBalance(row)
                    return <div key={row.id} className="flex flex-wrap items-center pl-3 pr-1 hover:bg-muted/30 sm:pl-5 sm:pr-3">
                      <button type="button" onClick={() => onClickAccount?.(row)}
                        className="grid min-h-[76px] min-w-0 flex-1 grid-cols-[2.25rem_minmax(0,1fr)_fit-content(48%)] content-center items-center gap-x-2.5 gap-y-1 py-3 text-left sm:flex sm:min-h-20 sm:gap-4">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full sm:h-11 sm:w-11" style={{ background: group.color + '18' }}>
                          <AccountBrand account={row} size={24}><TypeIcon type={group.type} size={24} /></AccountBrand>
                        </span>
                        <span className="contents min-w-0 flex-1 gap-1 sm:flex sm:flex-col">
                          <span title={row.name} className="truncate text-[15px] font-medium sm:text-base">{row.name}</span>
                          <span className="col-span-2 col-start-2 row-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground empty:hidden sm:text-sm">
                            {!isCountedInTotal(row) && <span className="text-amber-700 dark:text-amber-300">{t('accounts.excludeFromTotal.badge')}</span>}
                            {row.card_last_four && <span>•• {row.card_last_four}</span>}
                            {group.type === 'credit_card' && row.credit_limit != null && <span>{t('detail.account.creditLimit')} <Amount value={row.credit_limit} currency={currency} size="sm" tone="muted" /></span>}
                          </span>
                        </span>
                        <span className="col-start-3 row-start-1 ml-auto text-right tabular-nums [overflow-wrap:anywhere] sm:max-w-[48%]">
                          <Amount value={balance} currency={currency} compact={false} bold showCurrency
                            tone={balance < 0 ? 'negative' : 'default'} className="whitespace-normal sm:text-lg" />
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {count !== null && <>{count} {t('home.topAccounts.countUnit')} · </>}{currency}
                          </span>
                        </span>
                      </button>
                      {onAdjustBalance && <button type="button" disabled={!canManage}
                        onClick={() => onAdjustBalance(row)}
                        className="ml-5 hidden rounded-md border px-3 py-2 text-xs text-muted-foreground hover:bg-muted disabled:opacity-50 lg:block">
                        {t('accounts.button.adjustBalance')}
                      </button>}
                      {canManage && <DropdownMenu>
                        <DropdownMenuTrigger aria-label={actions + ' ' + row.name}
                          title={group.type === 'credit_card' && !row.billing_day ? t('accounts.credit.statement.goSetBillingDay') : actions}
                          className="grid h-11 w-10 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted sm:ml-4">
                          <Ellipsis size={18} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => onEdit(row)}>{t('common.edit')}</DropdownMenuItem>
                          {onAdjustBalance && <DropdownMenuItem className="lg:hidden" onSelect={() => onAdjustBalance(row)}>{t('accounts.button.adjustBalance')}</DropdownMenuItem>}
                          {onDelete && <DropdownMenuItem className="text-destructive" onSelect={() => onDelete(row)}>{t('common.delete')}</DropdownMenuItem>}
                        </DropdownMenuContent>
                      </DropdownMenu>}
                      {group.isLiability && <PaymentDetails row={row} statement={creditStatements?.[row.id]} />}
                    </div>
                  })}
                </div>}
              </div>
            })}
          </div>
        </section>
      })}
  </>
}
