import { SeanBalanceSheets } from '@beecount/web-features'
import { useAuth } from '../../context/AuthContext'

export function SeanBalanceSheetsPage() {
  const { token } = useAuth()
  return <SeanBalanceSheets token={token} key={token} />
}
