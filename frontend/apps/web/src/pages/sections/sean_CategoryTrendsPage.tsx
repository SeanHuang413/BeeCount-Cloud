import { useRef } from 'react'
import { SeanCategoryTrendsPanel } from '@beecount/web-features'
import { useAuth } from '../../context/AuthContext'
import { useLedgers } from '../../context/LedgersContext'
import { useSeanReportData } from './sean_shared/useSeanReportData'

export function SeanCategoryTrendsPage() {
  const { token } = useAuth()
  const { activeLedgerId, currency } = useLedgers()
  const emptyNow = useRef(new Date())
  // The trend panel handles currency snapshots and missing-rate warnings itself.
  const { metadata: current, transactions, categories, loading, error, load } = useSeanReportData({
    token, ledgerId:activeLedgerId, currency, categories:true, originalCurrency:true,
    range:()=>{
      const now = new Date()
      return {dateFrom:new Date(now.getFullYear(),now.getMonth()-12,1).toISOString()}
    },
  })
  if (!activeLedgerId) return <div className="mx-auto max-w-[1440px] py-10 text-sm text-muted-foreground">请选择账本后查看分类消费趋势。</div>
  return <div className="mx-auto max-w-[1440px]">
    <SeanCategoryTrendsPanel key={activeLedgerId ?? 'none'} transactions={transactions}
      categories={categories} currency={currency} now={current?.refreshedAt ?? emptyNow.current}
      loading={loading} error={error} total={current?.total ?? 0} truncated={current?.truncated ?? false}
      categoryTruncated={current?.entityTruncated ?? false} onRefresh={() => void load()} />
  </div>
}
