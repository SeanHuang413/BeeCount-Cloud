import { RefreshCw } from 'lucide-react'
import { prepareReportTransactions, DashboardHelp } from '@beecount/web-features'
import { useContext, useEffect, useMemo, useState } from 'react'
import { readBudgetStarts, saveBudgetStarts, type BudgetStarts, readBudgetHistory, type BudgetHistory, readBudgetAnalysis, saveBudgetAnalysis, type BudgetRecord, type BudgetEdit } from '@beecount/api-client'
import { useAttachmentCache } from '../../context/AttachmentCacheContext'
import { BudgetIcons, BudgetIcon, BudgetAnalysis, BudgetDiagnosis, budgetMonths, budgetPeriodLabel, shiftBudgetMonth, MonthSwitcher } from '@beecount/web-features'
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger, DialogClose } from '@beecount/ui'
import { useAuth } from '../../context/AuthContext'
import { useLedgers } from '../../context/LedgersContext'
import { SeanReportScope, reportScopeText } from './sean_shared/SeanReportScope'
import { ReportCache } from './sean_shared/SeanReportCache'
import { readTransactionRange } from './sean_shared/transactionRanges'
import { readBudgetEarlier, REPORT_LIMIT, type Progress } from './sean_shared/readReportData'
import { useSeanReportData } from './sean_shared/useSeanReportData'

export default function SeanBudgetAnalysisPage() {
  const { token } = useAuth()
  const { activeLedgerId, currentLedger, currency } = useLedgers()
  if (!activeLedgerId || !currentLedger) return <p>请先选择账本</p>
  const day = Math.max(1, Math.min(28, currentLedger.month_start_day ?? 1))
  return <Center key={JSON.stringify([token, activeLedgerId, day, currency])} ledger={activeLedgerId}
    token={token} currency={currency} day={day} viewer={currentLedger.role === 'viewer'} />
}

function Center({ ledger, token, day, currency, viewer }: {
  ledger: string; token: string; day: number; currency: string; viewer: boolean
}) {
  const current = budgetPeriodLabel(new Date(), day)
  const [key, setKey] = useState(current)
  const [analysisMode, modeSet] = useState('月')
  const [refresh, setRefresh] = useState(0)
  const [saved, setSaved] = useState<BudgetStarts>()
  const [draft, setDraft] = useState<Map<string,string>>()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsError, setSettingsError] = useState('')
  const startMonths = useMemo(()=>new Map(Object.entries(saved?.months ?? {})),[saved])
  const settings = draft ?? startMonths
  const [tab, setTab] = useState(0)
  const [count, setCount] = useState(6)
  const offsets = tab === 1
  const diagnosis = tab === 2
  const [receiptMonth, setReceiptMonth] = useState(current)
  const mode = diagnosis ? '建议' : offsets ? '月' : analysisMode
  const selected = offsets ? receiptMonth : key
  const openOffsets = () => {
    setReceiptMonth(analysisMode === '月' ? key : current)
    setTab(1)
  }
  const [history, setHistory] = useState<BudgetHistory>()
  const [records, setRecords] = useState<BudgetRecord[]>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [receiptRevision, setReceiptRevision] = useState(0)
  const months = diagnosis ? Array.from({length:count}, (_,i)=>shiftBudgetMonth(current,i-count))
    : budgetMonths(mode, selected, current)
  const boundary = (m: string) => new Date(+m.slice(0, 4), +m.slice(5) - 1, day).toISOString()
  const start = !offsets && mode === '月' ? key.slice(0,4)+'-01' : months[0]
  const end = months[months.length-1]
  const dateFrom = boundary(months[0])
  const yearFrom = boundary(start)
  const dateTo = boundary(shiftBudgetMonth(end, 1))
  const last = new Date(dateTo)
  last.setDate(last.getDate()-1)
  const report = useSeanReportData({ token, ledgerId: ledger, currency, categories: true, budgets: true,
    periodKey: JSON.stringify([offsets,mode,start,end,day]),
    range: () => ({dateFrom, dateTo, txType:'expense'}) })
  const {previewMap, ensureLoadedMany} = useAttachmentCache()
  useEffect(()=>{
    const ids = report.iconCategories?.flatMap(c=>c.icon_cloud_file_id ? [c.icon_cloud_file_id] : [])
    if (ids?.length) ensureLoadedMany(ids)
  },[report.iconCategories,ensureLoadedMany])
  const stamp = report.started
  const cache = useContext(ReportCache)
  const raw = report.metadata?.transactions
  const [earlier, setEarlier] = useState<{
    raw: typeof raw; data?: Awaited<ReturnType<typeof readBudgetEarlier>>; progress?: Progress; failed?: boolean
  }>()
  useEffect(()=>{
    if (!raw || yearFrom === dateFrom) return
    let active = true
    const progress = (value:Progress)=>{if (active) setEarlier({raw,progress:value})}
    const remaining = REPORT_LIMIT - raw.length
    const request = cache && remaining > 0
      ? readTransactionRange(cache, token, ledger, new Date(),
          { dateFrom: yearFrom, dateTo: dateFrom, txType: 'expense' },
          update => { if (!Array.isArray(update)) progress(update) }, remaining).promise.then(result => result?.tx ?? null)
      : readBudgetEarlier(token, ledger, yearFrom, dateFrom, raw.length, () => active, progress)
    request.then(data=>{if(active) setEarlier({raw,data})})
      .catch(()=>{if(active) setEarlier({raw,failed:true})})
    return ()=>{active=false}
  },[cache,raw,yearFrom,dateFrom,token,ledger])
  const batch = earlier?.raw === raw ? earlier : undefined
  const previous = useMemo(()=>batch?.data && prepareReportTransactions(batch.data.transactions,currency,stamp),
    [batch?.data,currency,stamp])
  const yearStatus = yearFrom===dateFrom ? undefined : batch?.failed ? '年度数据读取失败，请刷新重试'
    : batch?.data === null || batch?.data?.truncated ? '年度数据超过 10,000 笔，已暂停累计'
    : previous && (previous.invalidCount || previous.ignoredCount) ? '历史交易缺少本位币快照或金额、日期无效，已暂停累计'
    : previous ? undefined : '年度数据加载中'+(batch?.progress ? ' '+batch.progress.loaded+' / '+batch.progress.target+' 笔' : '…')
  useEffect(() => {
    let active = true
    setRecords(undefined)
    setError('')
    if (stamp) Promise.all([
      cache?.read(['budget-history',token,ledger],new Date(),()=>readBudgetHistory(token,ledger),undefined,180_000).promise
        ?? readBudgetHistory(token, ledger),
      readBudgetAnalysis(token, ledger, start, end, offsets ? {dateFrom,dateTo} : undefined),
    ]).then(([versions, data]) => {
      if (active) { setHistory(versions); setRecords(data) }
    })
      .catch(() => { if (active) setError('预算历史或报销记录读取失败，请刷新。') })
    return () => { active = false }
  }, [cache, token, ledger, stamp, start, end, offsets, dateFrom, dateTo, receiptRevision])
  useEffect(() => {
    let active = true
    setSettingsError('')
    setSaved(undefined)
    readBudgetStarts(token, ledger).then(data => {
      if (active) { setSaved(data); setDraft(undefined) }
    }).catch(()=>{ if (active) setSettingsError('预算日期读取失败，请刷新重试。') })
    return () => {active=false}
  }, [token, ledger, refresh])
  async function saveMonths() {
    if (!saved || !draft || busy || viewer) return
    setBusy(true)
    setSettingsError('')
    try {
      setSaved(await saveBudgetStarts(token,ledger,{revision:saved.revision,months:Object.fromEntries(draft)}))
      setDraft(undefined)
      setSettingsOpen(false)
    } catch (e) {
      setSettingsError(e instanceof Error ? e.message : '预算日期保存失败，请重试。')
    } finally {setBusy(false)}
  }
  async function save(edit: BudgetEdit) {
    setBusy(true)
    setError('')
    try {
      await saveBudgetAnalysis(token, ledger, edit)
      setReceiptRevision(v => v+1)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败，请刷新后核对金额和分类。')
      return false
    } finally { setBusy(false) }
  }
  const year = +key.slice(0, 4)
  const rangeLabel = `${offsets?'到账期':'统计期'} ${new Date(boundary(months[0])).toLocaleDateString()} – ${last.toLocaleDateString()}`
  return <BudgetIcons categories={report.categories} previews={previewMap}><main className="mx-auto max-w-[1440px] space-y-2 md:space-y-4">
    <header className="flex flex-wrap items-center gap-x-1 gap-y-1 border-b pb-2 md:space-y-4 md:block md:border-0 md:pb-0">
    <div className="contents md:flex md:flex-wrap md:items-center md:justify-between md:gap-3">
      <div className="flex items-center md:gap-1 max-md:[&>button]:size-8"><h1 className="text-base font-bold tracking-tight md:text-2xl">预算<span className="hidden md:inline">分析</span>中心</h1>
          <DashboardHelp title={offsets?"报销说明":"预算说明"} text={offsets ? `${rangeLabel}。按到账月核对，包含分类名含“报销”或“reimburs”的收入和手动匹配的收入。抵扣以预算归属月实际支出为限。搜索只筛选列表。` : `${rangeLabel}。每月 ${day} 日起算，默认从首次可查记录起算，可为各项单独指定起止年月，调额当期生效，同期取最后一次。全年计划按本期额度预估剩余有效月份。每日可用按本期剩余预算均分，含今天，超支后为零。满 7 天后，仅将本期在至少两天有支出的分类按日均推算至期末，其他支出和已确认报销只计一次。年度累计可用为年初至本期的预算减去同期已用。${batch?.data ? "年初至上期已读取 "+batch.data.transactions.length+" / "+batch.data.total+" 笔。" : ""}历史月按周期天数计算日均支出。全年剩余预算包含未来月份，月均可用仅计算含本月在内的剩余有效月份。年底预测按已结束的有效月份平均支出估算未来月份，本月优先用期末预测。近12个月和历史年度只按有预算的月份计算月均，含零支出月份。${reportScopeText(report.metadata)}`}/></div>
      <div className="contents md:flex md:flex-wrap md:items-center md:gap-2">
        <div className="order-3 flex w-full flex-wrap items-center justify-between gap-1 md:contents">
        {diagnosis && <>
          <div className="flex rounded-lg bg-muted p-0.5">{[3,6,12].map(n=>
            <button key={n} disabled={busy} aria-pressed={count===n} className="rounded-md px-2 py-2 text-xs aria-pressed:bg-background aria-pressed:shadow-sm"
              onClick={()=>setCount(n)}>近{n}期</button>)}</div>
          <small className="text-muted-foreground md:hidden">{start.slice(2)} 至 {end.slice(2)}</small>
        </>}
        {tab===0 && <div className="flex rounded-lg bg-muted p-0.5 md:p-1">{['月','年','近12个月'].map(m =>
          <button key={m} disabled={busy} aria-pressed={mode === m} className="rounded-md px-1.5 py-2 text-xs md:px-3 md:py-1.5 md:text-sm aria-pressed:bg-background aria-pressed:shadow-sm"
            onClick={() => {modeSet(m); setKey(current)}}>{m}</button>)}</div>}
        {mode === '月' && <div className="md:contents max-md:[&_input]:w-[106px] max-[370px]:[&_input]:!w-[98px] max-md:[&_input]:px-0 max-md:[&_input]:text-xs max-md:[&_button]:w-8"><MonthSwitcher value={selected} max={current} onChange={offsets ? setReceiptMonth : setKey}/></div>}
        {mode === '年' && <div className="flex items-center gap-2"><Button variant="outline" aria-label="上一年" onClick={() => setKey((year-1)+'-01')}>‹</Button>
          {year} 年<Button variant="outline" aria-label="下一年" disabled={year >= +current.slice(0,4)} onClick={() => setKey((year+1)+'-01')}>›</Button></div>}
        </div>
        {tab===0 && saved && history && report.metadata && <Dialog open={settingsOpen} onOpenChange={open=>{
          if (busy) return
          setSettingsOpen(open)
          setDraft(undefined)
          setSettingsError('')
        }}>
          <DialogTrigger asChild>
            <Button variant="outline" className="order-2 max-[370px]:order-1 max-[370px]:ml-auto max-md:h-9 max-md:px-2" aria-label="设置预算起止月">起止月</Button>
          </DialogTrigger>
          <DialogContent showCloseButton={!busy} className="flex max-h-[85dvh] max-w-2xl flex-col gap-3 p-4 text-sm sm:p-6">
            <DialogTitle className="pr-6">设置预算起止月</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              起止月均计入统计。分类留空的日期跟随总预算，总预算未填结束月则长期有效。首次记录前按最早额度估算。设置仅对本人和当前账本生效。
            </DialogDescription>
            <div className="grid min-h-0 gap-2 overflow-y-auto overscroll-contain sm:grid-cols-2">
              {report.budgets.map(b=>{
                const settingKey = b.type==='total' ? 'total' : 'category:'+b.category_id
                const endKey = 'end:'+settingKey
                const from = settings.get(settingKey) ?? settings.get('total')
                const to = settings.get(endKey) ?? settings.get('end:total')
                const invalid = from && to && from > to
                const first = history[b.id]?.[0]
                const month = first && budgetPeriodLabel(new Date(first.at),day)
                const name = b.type==='total' ? '总预算' : b.category_name || report.categories.find(c=>c.id===b.category_id)?.name || b.category_id
                if ((b.period && b.period!=='monthly') || (b.type!=='total' && !b.category_id)) return null
                return <div key={b.id} className="min-w-0 space-y-2 rounded-lg bg-muted/40 p-3">
                  <div><BudgetIcon id={b.category_id} total={b.type==='total'}/>{name}
                    <small className="block text-muted-foreground">{first ? '首次记录 '+month+' · '+first.amount+' '+currency : '无历史额度，缺失按 0 计'}</small>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[settingKey,endKey].map(key=>{
                      const isEnd = key===endKey
                      const title = isEnd ? '结束月' : '起始月'
                      const inherited = isEnd ? to : from
                      return <label key={key} className="min-w-0 text-xs">{title}
                        <input type="month" className="mt-1 block w-full min-w-0 rounded border bg-background px-1 py-2"
                          aria-label={name+title} aria-invalid={!!invalid} min="0001-01" max={isEnd?'9999-12':current}
                          disabled={viewer || busy} value={settings.get(key) ?? ''}
                          onChange={e=>{
                            if (!e.target.validity.valid) return
                            const next = new Map(settings)
                            if (e.target.value) next.set(key,e.target.value)
                            else next.delete(key)
                            setSettingsError('')
                            setDraft(next)
                          }}/>
                        {!settings.has(key) && <span className="block pt-1 text-muted-foreground">{inherited ? '跟随 '+inherited : isEnd ? '长期有效' : '按首次记录'}</span>}
                      </label>
                    })}
                  </div>
                  {invalid && <p className="text-xs text-destructive">结束月不能早于起始月</p>}
                </div>
              })}
            </div>
            {settingsError && <p role="alert" className="text-destructive">{settingsError}</p>}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
              {!viewer && <Button variant="outline" className="mr-auto" disabled={busy || !settings.size} onClick={()=>setDraft(new Map())}>恢复默认</Button>}
              <DialogClose asChild><Button variant="outline" disabled={busy}>{viewer ? '关闭' : '取消'}</Button></DialogClose>
              {!viewer && <Button disabled={busy || !draft} onClick={saveMonths}>{busy ? '保存中…' : '保存设置'}</Button>}
            </div>
          </DialogContent>
        </Dialog>}
        <Button aria-label="刷新" className="order-2 max-[370px]:order-1 max-md:size-9 max-md:p-0" variant="outline" disabled={busy || report.loading} onClick={() => {void report.load(); setRefresh(v=>v+1)}}><RefreshCw className="size-4 md:hidden"/><span className="hidden md:inline">刷新</span></Button>
      </div>
    </div>
    <div className="order-1 ml-auto flex items-center max-[370px]:order-2 max-[370px]:w-full max-[370px]:justify-around md:ml-0 md:flex-wrap md:gap-2 md:border-b">
      {['预算分析','报销','预算建议'].map((label,i)=><button key={label} disabled={busy} aria-pressed={tab===i}
        className="border-b-2 border-transparent px-1.5 py-2 text-xs md:px-3 md:text-sm font-medium text-muted-foreground aria-pressed:border-primary aria-pressed:text-foreground"
        onClick={()=>{if (i===1 && !offsets) openOffsets(); else setTab(i)}}>
          <span className="md:hidden">{['分析','报销','建议'][i]}</span><span className="hidden md:inline">{label}</span></button>)}
      <small className="ml-auto hidden text-muted-foreground md:block">{rangeLabel}</small>
    </div>
    </header>
    {!settingsOpen && settingsError && <p role="alert" className="text-destructive">{settingsError}</p>}
    {!saved && !settingsError && <p>正在读取预算日期…</p>}

    <SeanReportScope metadata={report.metadata} progress={report.progress}/>
    {!!report.preview.length && <section className="rounded-xl border bg-card p-4 text-sm">
      <h2 className="mb-2 font-medium">最近支出 · 正在汇总预算</h2>
      {report.preview.map(tx=><div key={tx.id} className="flex items-center gap-2 py-1">
        <span className="text-muted-foreground">{new Date(tx.happened_at).toLocaleDateString()}</span>
        <span className="min-w-0 flex-1 truncate">{tx.category_name || '未分类'} {tx.note}</span>
        <span className="text-expense">{tx.amount} {tx.currency_code || currency}</span>
      </div>)}
    </section>}
    {(error || report.error) && <p role="alert" className="text-destructive">{error || '读取预算或交易失败，请刷新。'}</p>}
    {!error && !report.error && (!records || !report.metadata) && <p>正在读取预算与交易…</p>}
    {diagnosis && saved && records && history && report.metadata && <BudgetDiagnosis startMonths={startMonths} key={report.scopeKey}
      {...{months,day,current,currency,records,history}} transactions={report.transactions}
      categories={report.categories} budgets={report.budgets}
      incomplete={!!(report.metadata.truncated || report.metadata.entityTruncated || report.metadata.invalidCount || report.metadata.ignoredCount)}/>}
    {!diagnosis && saved && records && history && report.metadata && <BudgetAnalysis
      incomplete={!!(report.metadata.truncated || report.metadata.entityTruncated || report.metadata.invalidCount || report.metadata.ignoredCount)}
      previousTransactions={previous?.transactions} yearStatus={yearStatus}
      startMonths={startMonths} history={history} key={report.scopeKey+JSON.stringify([...startMonths])} {...{months, day, currency, current, records, save, busy, viewer, mode}}
      onOffsets={openOffsets} picker={offsets ? {token, ledgerId:ledger, dateFrom, dateTo:report.metadata.scope.dateTo || dateTo} : undefined}
      transactions={report.transactions} categories={report.categories} budgets={report.budgets}/>}
  </main></BudgetIcons>
}
