import { useEffect, useState } from 'react'
import { ChartColumn, Tags, PiggyBank, ScrollText, ChartSpline, BriefcaseBusiness, ArrowRightLeft, Repeat2, ChartCandlestick, LayoutDashboard, ChartNoAxesCombined, ChevronDown, ChevronRight, Landmark, WalletCards, ChartPie, CreditCard, ShieldCheck, Wallet, TrendingUp } from 'lucide-react'
import { useT } from '@beecount/ui'
import type { AppSection } from '../../nav'

const DIRECT = [
  ['sean-dashboard', 'nav.seanDashboard', LayoutDashboard],
  ['sean-finance-overview', 'nav.seanFinanceOverview', WalletCards],
  ['sean-assets', 'nav.seanAssets', Wallet],
  ['sean-credit-cards', 'nav.seanCreditCards', CreditCard],
  ['sean-budget-analysis', 'nav.seanBudgetAnalysis', ChartPie],
  ['sean-benefits', 'nav.seanBenefits', ShieldCheck],
  ['sean-balance-sheets', 'nav.seanBalanceSheets', Landmark],
] as const

const GROUPS = [
  {
    id: 'analysis', label: 'nav.group.seanAnalysis', icon: ChartNoAxesCombined,
    items: [
      ['sean-category-trends', 'nav.seanCategoryTrends', ChartColumn],
      ['sean-tag-analysis', 'nav.seanTagAnalysis', Tags],
    ],
  },
  {
    id: 'term-deposits', label: 'nav.group.seanTermDeposits', icon: Landmark,
    items: [
      ['sean-term-deposit-summary', 'nav.seanTermDepositSummary', PiggyBank],
      ['sean-term-deposits', 'nav.seanTermDeposits', ScrollText],
      ['sean-term-trends', 'nav.seanTermTrends', ChartSpline],
    ],
  },
  {
    id: 'investments', label: 'nav.group.seanInvestments', icon: TrendingUp,
    items: [
      ['sean-investment-summary', 'nav.seanInvestmentSummary', ChartPie],
      ['sean-investment-positions', 'nav.seanInvestmentPositions', BriefcaseBusiness],
      ['sean-investment-trades', 'nav.seanInvestmentTrades', ArrowRightLeft],
      ['sean-investment-round-trips', 'nav.seanInvestmentRoundTrips', Repeat2],
      ['sean-investment-trends', 'nav.seanInvestmentTrends', ChartCandlestick],
    ],
  },
] as const

type GroupId = typeof GROUPS[number]['id']
const activeGroup = (section: AppSection) => GROUPS.find(group => group.items.some(([key]) => key === section))?.id ?? null

export function SeanCustomFeatureMenu({ currentSection, onNavigate }: {
  currentSection: AppSection
  onNavigate: (section: AppSection) => void
}) {
  const t = useT()
  const [expanded, setExpanded] = useState<GroupId | null>(() => activeGroup(currentSection))
  useEffect(() => { setExpanded(activeGroup(currentSection)) }, [currentSection])

  return <div>
    {DIRECT.map(([section, label, Icon]) => <button key={section} type="button"
      aria-current={currentSection === section ? 'page' : undefined}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 min-h-8 py-1.5 md:py-2 text-left text-[12px] font-medium hover:bg-muted/60 aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary"
      onClick={() => onNavigate(section)}>
      <Icon className="h-3.5 w-3.5 shrink-0" />{t(label)}
    </button>)}
    <div role="separator" className="my-1 border-t border-border/60" />
    {GROUPS.map(group => {
      const Icon = group.icon
      const open = expanded === group.id
      const active = activeGroup(currentSection) === group.id
      return <div key={group.id}>
        <button type="button" aria-expanded={open} aria-controls={`sean-menu-${group.id}`}
          className={`flex w-full items-center gap-2 rounded-lg px-2.5 min-h-8 py-1.5 md:py-2 text-left text-[12px] hover:bg-muted/60 ${active ? 'font-medium text-primary' : 'text-foreground'}`}
          onClick={() => setExpanded(open ? null : group.id)}>
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 flex-1">{t(group.label)}</span>
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>
        <div id={`sean-menu-${group.id}`} hidden={!open} className="ml-4 border-l border-border/60 pl-1">
          {group.items.map(([section, label, ItemIcon]) => <button key={section} type="button"
            aria-current={currentSection === section ? 'page' : undefined}
            className={`flex items-center gap-2 w-full rounded-lg px-3 min-h-8 py-1.5 md:py-2 text-left text-[12px] hover:bg-muted/60 ${currentSection === section ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground'}`}
            onClick={() => onNavigate(section)}><ItemIcon aria-hidden className="size-3.5 shrink-0" />{t(label)}</button>)}
        </div>
      </div>
    })}
  </div>
}
