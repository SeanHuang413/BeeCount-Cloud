import { InvestmentHistory } from '@beecount/web-features'
import { useAuth } from '../../context/AuthContext'

export function SeanInvestmentTrendsPage() {
  const { token } = useAuth()
  return <div className="mx-auto max-w-[1440px] space-y-5"><h1 className="text-2xl font-bold">投资趋势</h1><InvestmentHistory key={token} token={token} /></div>
}
