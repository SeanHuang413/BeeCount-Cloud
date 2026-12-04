import { SeanInvestmentPanel } from '@beecount/web-features'
import { useAuth } from '../../context/AuthContext'

function InvestmentPage({ mode }: { mode: 'summary' | 'positions' | 'trades' }) {
  const { token } = useAuth()
  return <SeanInvestmentPanel key={token + mode} token={token} mode={mode} />
}
export const SeanInvestmentSummaryPage = () => <InvestmentPage mode="summary" />
export const SeanInvestmentPositionsPage = () => <InvestmentPage mode="positions" />
export const SeanInvestmentTradesPage = () => <InvestmentPage mode="trades" />
