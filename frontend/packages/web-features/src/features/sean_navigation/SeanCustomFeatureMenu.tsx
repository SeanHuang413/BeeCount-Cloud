import { useEffect, useState } from 'react'
import { LayoutDashboard, ChartNoAxesCombined, ChevronDown, ChevronRight, Landmark, WalletCards, ChartPie } from 'lucide-react'
import { useT } from '@beecount/ui'
import type { AppSection } from '../../nav'

const GROUPS = [
  {
    id: 'assets', label: 'nav.group.seanAssets', icon: WalletCards,
    items: [
      ['sean-assets', 'nav.seanAssets'],
      ['sean-credit-cards', 'nav.seanCreditCards'],
      ['sean-benefits', 'nav.seanBenefits'],
    ],
  },
  {
    id: 'investments', label: 'nav.group.seanInvestments', icon: ChartNoAxesCombined,
    items: [
      ['sean-investment-summary', 'nav.seanInvestmentSummary'],
      ['sean-investment-positions', 'nav.seanInvestmentPositions'],
      ['sean-investment-trades', 'nav.seanInvestmentTrades'],
      ['sean-investment-trends', 'nav.seanInvestmentTrends'],
    ],
  },
  {
    id: 'term-deposits', label: 'nav.group.seanTermDeposits', icon: Landmark,
    items: [
      ['sean-term-deposit-summary', 'nav.seanTermDepositSummary'],
      ['sean-term-deposits', 'nav.seanTermDeposits'],
      ['sean-term-trends', 'nav.seanTermTrends'],
    ],
  },
  {
    id: 'analysis', label: 'nav.group.seanAnalysis', icon: ChartNoAxesCombined,
    items: [
      ['sean-category-trends', 'nav.seanCategoryTrends'],
      ['sean-tag-analysis', 'nav.seanTagAnalysis'],
      ['sean-account-reconciliation', 'nav.seanAccountReconciliation'],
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
    <button type="button" aria-current={currentSection === 'sean-dashboard' ? 'page' : undefined}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium hover:bg-muted/60 aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary"
      onClick={() => onNavigate('sean-dashboard')}>
      <LayoutDashboard className="h-3.5 w-3.5" />{t('nav.seanDashboard')}
    </button>
    <button type="button" aria-current={currentSection === 'sean-budget-analysis' ? 'page' : undefined}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium hover:bg-muted/60 aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary"
      onClick={() => onNavigate('sean-budget-analysis')}>
      <ChartPie className="h-3.5 w-3.5" />{t('nav.seanBudgetAnalysis')}
    </button>
    <button type="button" aria-current={currentSection === 'sean-finance-overview' ? 'page' : undefined}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium hover:bg-muted/60 aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary"
      onClick={() => onNavigate('sean-finance-overview')}>
      <WalletCards className="h-3.5 w-3.5" />{t('nav.seanFinanceOverview')}
    </button>
    {GROUPS.map(group => {
      const Icon = group.icon
      const open = expanded === group.id
      const active = activeGroup(currentSection) === group.id
      return <div key={group.id}>
        <button type="button" aria-expanded={open} aria-controls={`sean-menu-${group.id}`}
          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] hover:bg-muted/60 ${active ? 'font-medium text-primary' : 'text-foreground'}`}
          onClick={() => setExpanded(open ? null : group.id)}>
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 flex-1">{t(group.label)}</span>
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>
        <div id={`sean-menu-${group.id}`} hidden={!open} className="ml-4 border-l border-border/60 pl-1">
          {group.items.map(([section, label]) => <button key={section} type="button"
            aria-current={currentSection === section ? 'page' : undefined}
            className={`block w-full rounded-lg px-3 py-2 text-left text-[12px] hover:bg-muted/60 ${currentSection === section ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground'}`}
            onClick={() => onNavigate(section)}>{t(label)}</button>)}
        </div>
      </div>
    })}
  </div>
}
