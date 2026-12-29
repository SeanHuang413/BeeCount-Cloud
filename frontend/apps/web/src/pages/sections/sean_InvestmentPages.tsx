import { SeanInvestmentPanel, InvestmentRoundTrips } from '@beecount/web-features'
import { useAuth } from '../../context/AuthContext'

function InvestmentPage({ mode }: { mode: 'summary' | 'positions' | 'trades' }) {
  const { token } = useAuth()
  return <SeanInvestmentPanel key={token + mode} token={token} mode={mode} />
}
export function SeanInvestmentRoundTripsPage() {
  const { token } = useAuth()
  return <InvestmentRoundTrips key={token} token={token} />
}
export const SeanInvestmentSummaryPage = () => <InvestmentPage mode="summary" />
export const SeanInvestmentPositionsPage = () => <InvestmentPage mode="positions" />
export const SeanInvestmentTradesPage = () => <InvestmentPage mode="trades" />
