import { TermTrends } from '@beecount/web-features'
import { useAuth } from '../../context/AuthContext'

export function SeanTermTrendsPage() {
  const { token } = useAuth()
  return <TermTrends key={token} token={token} />
}
