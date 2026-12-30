import {
  ArrowDownLeft, ArrowRightLeft, ArrowUpRight, BadgeDollarSign, Banknote, CalendarDays,
  ChartCandlestick, ChartPie, Coins, CreditCard, FileText, Gift, Landmark, Layers, ListChecks,
  Percent, ReceiptText, RefreshCcw, ShieldCheck, Split, Tags, TrendingUp, Wallet, type LucideIcon
} from 'lucide-react'
import { AccountBrand } from '../../components/AccountBrand'
import type { BrandAccount } from '../../lib/accountBrand'
import { TypeIcon } from '../AccountTypeIcon'

const icons = new Map<string, LucideIcon>([
  ['income', ArrowDownLeft], ['expense', ArrowUpRight], ['transfer', ArrowRightLeft],
  ['buy', ArrowDownLeft], ['sell', ArrowUpRight], ['dividend', Coins], ['split', Split],
  ['bonus', Gift], ['reinvest', RefreshCcw], ['stock', ChartCandlestick], ['fund', ChartPie],
  ['etf', Layers], ['bond', BadgeDollarSign], ['investment', TrendingUp], ['term', Landmark],
  ['month', CalendarDays], ['plan', ListChecks], ['tag', Tags], ['category', ChartPie],
  ['benefit', ShieldCheck], ['credit', CreditCard], ['claim', ReceiptText], ['interest', Percent],
  ['account', Wallet], ['cash', Banknote],
])

export function RecordIcon({ kind, account }: { kind?: string | null; account?: BrandAccount }) {
  const Icon = icons.get(kind ?? '') ?? FileText
  const tone = kind === 'income' ? 'text-income' : kind === 'expense' ? 'text-expense'
    : kind === 'transfer' ? 'text-sky-600 dark:text-sky-400' : 'text-muted-foreground'
  return <span aria-hidden="true" className={'mr-1.5 inline-flex size-5 shrink-0 items-center justify-center align-middle ' + tone}>
    {account ? <AccountBrand account={account} size={18}>
      {account.account_type ? <TypeIcon type={account.account_type} size={17} /> : <Icon size={16} />}
    </AccountBrand> : <Icon size={16} />}
  </span>
}
