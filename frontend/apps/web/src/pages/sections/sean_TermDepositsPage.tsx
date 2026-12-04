import { SeanTermDepositsPanel } from '@beecount/web-features'
import { useAuth } from '../../context/AuthContext'
import { useLedgers } from '../../context/LedgersContext'

export function SeanTermDepositsPage() {
  const { token } = useAuth()
  const { currentLedger } = useLedgers()
  return <SeanTermDepositsPanel key={token + currentLedger?.ledger_id} token={token} ledger={currentLedger} mode="management" />
}

export function SeanTermDepositSummaryPage() {
  const { token } = useAuth()
  return <SeanTermDepositsPanel key={token} token={token} mode="summary" />
}
