import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { fetchSharedResources, fetchWorkspaceTags } from '@beecount/api-client'
import { DashboardHelp, TagPanel, tagMonths } from '@beecount/web-features'
import { useAuth } from '../../context/AuthContext'
import { useLedgers } from '../../context/LedgersContext'
import { useSeanReportData } from './sean_shared/useSeanReportData'
import { SeanReportScope, reportScopeText } from './sean_shared/SeanReportScope'
import { readReportEntities } from './sean_shared/readReportData'

const empty=new Map<string,string>()

export default function SeanTagAnalysisPage() {
  const {token}=useAuth()
  const {activeLedgerId,currentLedger,currency}=useLedgers()
  const [count,setCount]=useState(12)
  const [tab,setTab]=useState(0)
  const now=new Date()
  const months=tagMonths(count,now)
  const from=new Date(now.getFullYear(),now.getMonth()-count+1,1).toISOString()
  const report=useSeanReportData({token,ledgerId:activeLedgerId,currency,periodKey:from,
    range:()=>({dateFrom:from})})
  const {metadata,transactions,scopeKey}=report
  const needsNames=transactions.some(t=>t.tag_ids?.length)
  const stamp=report.started
  const [dictionary,setDictionary]=useState<{key:string;stamp:Date;names:Map<string,string>;partial:boolean}>()
  const shared=currentLedger?.role==='editor' || currentLedger?.role==='viewer'
  useEffect(()=>{
    if (!activeLedgerId || !stamp) return
    let active=true
    async function read(ledgerId:string) {
      const names=new Map<string,string>()
      let partial=false
      try {
        if (shared) {
          const bundle=await fetchSharedResources(token,ledgerId)
          for (const t of bundle.tags) if (t.name) names.set(t.sync_id,t.name)
        } else {
          const result=await readReportEntities(offset=>fetchWorkspaceTags(token,{ledgerId,limit:2000,offset}),()=>active)
          if (!result) return
          for (const t of result.items) names.set(t.id,t.name)
          partial=result.truncated
        }
      } catch { partial=true }
      if (active && stamp) setDictionary({key:scopeKey,stamp,names,partial})
    }
    void read(activeLedgerId)
    return ()=>{active=false}
  },[token,activeLedgerId,scopeKey,stamp,shared])
  const dict=dictionary?.key===scopeKey && dictionary.stamp===stamp ? dictionary : undefined
  if (!activeLedgerId) return <p>请先选择账本。</p>
  return <main className="mx-auto max-w-[1440px] space-y-2 md:space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-1">
      <div className="flex items-center"><h1 className="text-lg font-bold md:text-2xl">标签分析</h1>
        <DashboardHelp title="标签说明" text={`按当前账本的自然月统计带标签收支，不计转账和不计入统计的交易。默认隐藏 AI、图片和语音记账标签。包含条件可选任一或全部，排除优先。净收支为收入减支出。切换期间重置筛选。${reportScopeText(metadata)}`}/>
      </div>
      <div className="flex items-center gap-2">
        <select className="rounded-md border bg-background px-2 py-2 text-xs" aria-label="统计期间" value={count}
          onChange={e=>setCount(Number(e.target.value))}>
          {[1,3,6,12].map(n=><option key={n} value={n}>{n===1?'本月':'近'+n+'个月'}</option>)}
        </select>
        <button className="rounded-md border p-2" aria-label="刷新" disabled={report.loading} onClick={()=>void report.load()}>
          <RefreshCw className="size-4"/></button>
      </div>
    </header>
    <SeanReportScope progress={report.progress} metadata={metadata}/>
    {report.error ? <p role="alert">交易读取失败，请刷新。</p>
      : !metadata || (needsNames && !dict) ? <p role="status">正在读取标签和交易…</p>
      : <>
        {dict?.partial && needsNames && <p>标签列表不完整，部分交易按保存的标签名统计。</p>}
        <TagPanel key={scopeKey} {...{transactions,months,currency,tab,setTab}} names={needsNames?dict!.names:empty} now={metadata.refreshedAt}/>
      </>}
  </main>
}
