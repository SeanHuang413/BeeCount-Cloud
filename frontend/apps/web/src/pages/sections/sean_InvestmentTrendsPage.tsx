import { useContext, useCallback } from 'react'
import { ReportCache } from './sean_shared/SeanReportCache'
import { InvestmentHistory, readInvestmentInflows } from '@beecount/web-features'
import { useAuth } from '../../context/AuthContext'

export function SeanInvestmentTrendsPage() {
  const { token } = useAuth()
  const cache = useContext(ReportCache)
  const readFlows = useCallback<typeof readInvestmentInflows>((session, asOf, live) =>
    cache?.read(['investment-inflows', session, asOf], new Date(),
      current => readInvestmentInflows(session, asOf, current), undefined, 60_000).promise
      ?? readInvestmentInflows(session, asOf, live), [cache])
  return <div className="mx-auto max-w-[1440px] space-y-5"><h1 className="text-2xl font-bold">投资趋势</h1><InvestmentHistory key={token} token={token} readFlows={readFlows} /></div>
}
