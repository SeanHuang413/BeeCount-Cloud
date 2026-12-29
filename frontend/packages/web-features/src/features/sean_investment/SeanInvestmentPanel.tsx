import { CompactButton, CompactControls, useCompactControl } from '../sean_finance/CompactControls'
import { clearReportReads } from '@beecount/api-client'
import { useSeanRefresh } from '../../lib/useSeanRefresh'
import { DashboardHelp } from '../sean_dashboard/Help'
import { linkSoleAccount, unlinkedAccounts } from './accountLinking'
import { financeRequestId } from '../sean_finance/financeRequestId'
import { defaultPageSize, lastOffset, RecordPager } from '../sean_finance/RecordPager'
import { InvestmentOverview } from './InvestmentOverview'
import { RecordTransfer } from '../sean_finance/RecordTransfer'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { updateInvestmentPrices, createInvestmentPosition, createInvestmentTrade, deleteInvestmentTrade, fetchInvestments, fetchInvestmentTrades, linkInvestmentAccount, setInvestmentCash, setInvestmentGoals, updateInvestmentPosition, updateInvestmentTrade,
  type InvestmentKind, type InvestmentAccount, type InvestmentData, type InvestmentPosition, type InvestmentTrade, type InvestmentTradePage } from '@beecount/api-client'
import { Button, Card, CardContent, CardDescription, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@beecount/ui'
import { MoreHorizontal } from 'lucide-react'
import { ReportHelp } from '../../lib/ReportHelp'
import { SeanLabelBadge } from '../../lib/SeanLabelBadge'
import { filterInvestments, matchHoldings, type HoldingStatus } from './filters'
import { kindOptions } from './kinds'
import { InvestmentTradeFilters } from './InvestmentTradeFilters'
import { InvestmentTradeList } from './InvestmentTradeList'
import { InvestmentPositionList } from './InvestmentPositionList'
import { InvestmentAccountSettings } from './InvestmentAccountSettings'
import { InvestmentBatchPrices } from './InvestmentBatchPrices'
import { InvestmentAccountCards } from './InvestmentAccountCards'
import { InvestmentGoalsForm } from './InvestmentGoals'
import { InvestmentCashForm, InvestmentLinkForm, InvestmentPositionForm, InvestmentTradeForm } from './InvestmentForms'
import { actionNames, amount, investmentDateRange, units } from './format'

type Modal = { kind: 'accounts' } | { kind: 'prices' } | { kind: 'link' } | { kind: 'position'; row?: InvestmentPosition } | { kind: 'trade'; row?: InvestmentTrade; positionId?: string }
  | { kind: 'goals'; row: InvestmentPosition } | { kind: 'cash'; row: InvestmentAccount } | { kind: 'delete'; row: InvestmentTrade; request: string }
const selectClass = 'h-9 max-w-full rounded-md border bg-background px-2 text-sm'

const calculationHelp = '按已登记交易计算持仓和盈亏，采用移动加权平均成本；分红与费用单独计算。现金基准之前的变动视为已包含，之后的有效转账及投资交易用于推算现金。未录入的持仓及交易不包含在计算中，价格手动维护。原账本账户总额不因投资台账登记而改变。'

export function SeanInvestmentPanel({ token, mode }: { token: string; mode: 'summary' | 'positions' | 'trades' }) {
  const filters = useCompactControl()
  const [data, setData] = useState<InvestmentData | null>(null), [page, setPage] = useState<InvestmentTradePage | null>(null)
  const [account, setAccount] = useState('all'), [label, setLabel] = useState('all'), [positionFilter, setPositionFilter] = useState('all'), [offset, setOffset] = useState(0)
  const [kind, setKind] = useState<InvestmentKind | 'all'>('all')
  const [dateMode, setDateMode] = useState<'all' | 'day' | 'range'>('all')
  const [dateFrom, setDateFrom] = useState(new Date().toLocaleDateString('sv-SE')), [dateTo, setDateTo] = useState(new Date().toLocaleDateString('sv-SE'))
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [modal, setModal] = useState<Modal | null>(null), [details, setDetails] = useState<InvestmentPosition | null>(null)
  const [detailPage, setDetailPage] = useState<InvestmentTradePage | null>(null), [detailError, setDetailError] = useState(false), [detailOffset, setDetailOffset] = useState(0)
  const generation = useRef(0), guard = useRef(false)
  // Summary and position filters operate entirely on the loaded workspace.
  const [size, setSize] = useState(defaultPageSize)
  const [detailSize, setDetailSize] = useState(defaultPageSize)
  const tradeFilters = useMemo(() => mode === 'trades'
    ? { account, positionFilter, label, kind, offset, size, dateMode, dateFrom, dateTo } : null,
    [mode, account, positionFilter, label, kind, offset, size, dateMode, dateFrom, dateTo])
  const load = useCallback(async () => {
    const request = ++generation.current; setLoading(true); setError(''); setPage(null)
    try {
      const loadTrades = () => {
        if (!tradeFilters) return null
        const { account, positionFilter, label, kind, offset, size, dateMode, dateFrom, dateTo } = tradeFilters
        return fetchInvestmentTrades(token, {
          account_link_id: account === 'all' ? undefined : account,
          position_id: positionFilter === 'all' ? undefined : positionFilter,
          label: label === 'all' ? undefined : label === 'unclassified' ? '' : label.slice(6),
          kind: kind === 'all' ? undefined : kind.slice(5),
          ...investmentDateRange(dateMode, dateFrom, dateTo), offset, limit: size,
        })
      }
      const trades = loadTrades()?.then(value => {
        if (request === generation.current) setPage(value)
      }).catch(() => {
        if (request === generation.current) setError('投资交易读取失败，请刷新重试。')
      })
      const result = await fetchInvestments(token)
      if (request !== generation.current) return
      let workspace = result
      const linking = linkSoleAccount(token, result)
      if (linking) {
        try {
          await linking
          if (request !== generation.current) return
          workspace = await fetchInvestments(token)
        } catch (e) {
          if (request !== generation.current) return
          setError(`未能确认投资账户关联结果，请刷新重试。${e instanceof Error ? e.message : ''}`)
        }
      }
      if (request === generation.current) setData(workspace)
      await trades
    } catch (e) { if (request === generation.current) { setData(null); setPage(null); setError(e instanceof Error ? e.message : '投资资料读取失败，请刷新重试。') } }
    finally { if (request === generation.current) setLoading(false) }
  }, [token, mode, tradeFilters])
  useSeanRefresh(() => { void load() }, busy)
  useEffect(() => { setData(null) }, [token])
  useEffect(() => { void load(); return () => { generation.current++ } }, [load])
  useEffect(() => {
    let live = true; setDetailPage(null); setDetailError(false)
    if (details) fetchInvestmentTrades(token, { position_id: details.id, offset: detailOffset, limit: detailSize }).then(result => {
      if (!live) return
      const last = lastOffset(result.total, detailSize)
      if (detailOffset > last) setDetailOffset(last)
      else setDetailPage(result)
    }).catch(() => { if (live) setDetailError(true) })
    return () => { live = false }
  }, [token, details, detailOffset, detailSize, data])
  useEffect(() => {
    if (!page || busy || loading) return
    const last = lastOffset(page.total, size)
    if (offset > last) setOffset(last)
  }, [page, busy, loading, offset, size])
  const mutate = async (work: () => Promise<unknown>) => {
    if (guard.current) return; guard.current = true; setBusy(true); setError('')
    const request = generation.current
    try { await work(); if (request === generation.current) { setModal(null); setDetails(null); await load() } }
    catch (e) { if (request === generation.current) setError(`操作未完成：${e instanceof Error ? e.message : '请刷新并核对记录'}`) }
    finally { guard.current = false; if (request === generation.current || request + 1 === generation.current) setBusy(false) }
  }
  const canLink = data && data.sources.length > 1 && unlinkedAccounts(data).length > 0
  const accounts = data?.accounts.filter(row => account === 'all' || row.id === account) || []
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<HoldingStatus>('all')
  const filtered = filterInvestments(data?.positions || [], account, label, kind === 'all' ? null : kind.slice(5))

  const positions = mode === 'positions' ? matchHoldings(filtered, query, status) : filtered
  const title = mode === 'summary' ? '投资总览' : mode === 'positions' ? '持仓管理' : '投资交易记录'
  const showDetails = (row: InvestmentPosition) => { setDetailOffset(0); setDetails(row) }
  const tradeRows = (rows: InvestmentTrade[], readOnly = false) => <InvestmentTradeList rows={rows} positions={data?.positions || []} busy={busy} compact={readOnly} onEdit={readOnly ? undefined : row => setModal({ kind: 'trade', row })} onDelete={readOnly ? undefined : row => setModal({ kind: 'delete', row, request: financeRequestId() })} />

  const activeFilters = [account, label, kind, positionFilter, dateMode].filter(v => v !== 'all').length
    + (mode === 'positions' ? Number(!!query) + Number(status !== 'all') : 0)
  return <div className="mx-auto max-w-[1440px] space-y-2 md:space-y-5"><div className="flex flex-wrap items-center gap-1 md:items-start md:justify-between md:gap-3 [&>h1]:mr-auto md:[&>h1]:mr-0"><h1 className="text-base font-bold md:text-2xl">{title}{data && mode==='summary' && <DashboardHelp title="投资汇总" text={`${data.trade_count} 笔交易，更新于 ${new Date(data.as_of).toLocaleString()}。使用手动价格。${calculationHelp}`}/>}</h1>
      <div className="contents md:flex md:flex-wrap md:items-center md:gap-2">
      {data && <CompactButton label="筛选" control={filters} active={activeFilters} />}
      <div className="hidden md:contents">
        <RecordTransfer token={token} domain="investment" disabled={loading || busy} onImported={() => { void load() }} />
      </div>
      {mode !== 'summary' && <CompactControls>
        {mode === 'trades' ? <Button variant="outline" disabled={loading || busy} onClick={() => { clearReportReads('/sean-investments'); void load() }}>刷新资料</Button> : null}{mode === 'positions' ? <Button variant="outline" disabled={!data?.accounts.length || busy} onClick={() => setModal({ kind: 'position' })}>新增品种</Button> : null}
        <ReportHelp label="投资计算说明" text={calculationHelp} />
        {mode === 'positions' && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" className="h-9 w-9 p-0 md:h-10 md:w-10" aria-label="更多持仓管理" disabled={busy}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem disabled={loading} onSelect={() => { clearReportReads('/sean-investments'); void load() }}>刷新资料</DropdownMenuItem>{canLink && <DropdownMenuItem disabled={loading} onSelect={() => setModal({ kind: 'link' })}>关联投资账户</DropdownMenuItem>}<DropdownMenuItem disabled={!accounts.length} onSelect={() => setModal({ kind: 'accounts' })}>账户设置与现金核对</DropdownMenuItem></DropdownMenuContent></DropdownMenu>}
      </CompactControls>}
      {mode === 'summary' && <Button className="max-md:h-9 max-md:px-2 max-md:text-xs" variant="outline" disabled={loading || busy} onClick={() => { clearReportReads('/sean-investments'); void load() }}><span className="md:hidden">刷新</span><span className="hidden md:inline">刷新资料</span></Button>}
      {mode === 'trades' ? <Button className="max-md:h-9 max-md:px-2 max-md:text-xs" disabled={!data?.accounts.length || busy} onClick={() => setModal({ kind: 'trade' })}>新增交易</Button> : null}{mode === 'positions' ? <><Button className="max-md:h-9 max-md:px-2 max-md:text-xs" disabled={!data || busy || !positions.length} onClick={() => setModal({ kind: 'prices' })} aria-label="批量更新现价"><span className="md:hidden">批量调价</span><span className="hidden md:inline">批量更新现价</span></Button></> : null}</div></div>
    {error && !modal ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}{loading ? <p className="text-sm text-muted-foreground">正在读取投资资料…</p> : null}
    {data ? <>{mode !== 'summary' ? <InvestmentTradeFilters filters={filters} mode={mode} search={{ query, setQuery, status, setStatus }} data={data} positions={positions} disabled={busy} total={mode === 'positions' ? positions.length : page?.total} value={{ account, label, kind, position: positionFilter, dateMode, dateFrom, dateTo }} onChange={patch => { if (patch.account !== undefined) setAccount(patch.account); if (patch.label !== undefined) setLabel(patch.label); if (patch.kind !== undefined) setKind(patch.kind); if (patch.position !== undefined) setPositionFilter(patch.position); if (patch.dateMode !== undefined) setDateMode(patch.dateMode); if (patch.dateFrom !== undefined) setDateFrom(patch.dateFrom); if (patch.dateTo !== undefined) setDateTo(patch.dateTo); setOffset(0) }} onReset={() => { setQuery(''); setStatus('all'); setAccount('all'); setLabel('all'); setKind('all'); setPositionFilter('all'); setDateMode('all'); setOffset(0) }} /> : <><CompactControls control={filters}><div className="flex flex-wrap items-center gap-3 max-md:mt-2 max-md:[&_select]:max-w-[65vw]"><label className="text-sm">账户 <select aria-label="筛选投资账户" className={selectClass} disabled={busy} value={account} onChange={e => { setAccount(e.target.value); setPositionFilter('all'); setOffset(0) }}><option value="all">全部投资账户</option>{data.accounts.map(row => <option key={row.id} value={row.id}>{row.name} · {row.currency}</option>)}</select></label><label className="text-sm">标签 <select aria-label="筛选投资标签" className={selectClass} disabled={busy} value={label} onChange={e => { setLabel(e.target.value); setPositionFilter('all'); setOffset(0) }}><option value="all">全部标签</option><option value="unclassified">未分类</option>{data.labels.map(name => <option key={name} value={`label:${name}`}>{name}</option>)}</select></label>{label !== 'all' ? <SeanLabelBadge name={label === 'unclassified' ? null : label.slice(6)} /> : null}<label className="text-sm">类型 <select aria-label="筛选投资类型" className={selectClass} disabled={busy} value={kind} onChange={e => { setKind(e.target.value as InvestmentKind | 'all'); setPositionFilter('all'); setOffset(0) }}><option value="all">全部类型</option>{kindOptions(data.positions).map(([key, name]) => <option key={key} value={`kind:${key}`}>{name}</option>)}</select></label></div></CompactControls>
</>}
      {!data.accounts.length ? <Card><CardContent className="space-y-3 pt-6">
        {!data.sources.length ? <p>请先在账户管理中创建投资账户，或将已有账户的类型设为“投资账户”。</p>
          : canLink ? <>
            <p>选择要关联的投资账户，即可登记买卖。</p>
            <Button disabled={loading || busy} onClick={() => setModal({ kind: 'link' })}>选择投资账户开始</Button>
          </> : <Button disabled={loading || busy} onClick={() => { clearReportReads('/sean-investments'); void load() }}>重新检查并关联账户</Button>}
      </CardContent></Card> : null}
      {mode !== 'trades' && <InvestmentOverview positions={positions} onDetails={mode === 'summary' ? showDetails : undefined} />}
      {mode === 'summary' ? <InvestmentAccountCards accounts={accounts} busy={busy} /> : mode === 'positions' ? <><InvestmentPositionList token={token} rows={positions} busy={busy} onEdit={row => setModal({ kind: 'position', row })} onGoals={row => setModal({ kind: 'goals', row })} onTrade={row => setModal({ kind: 'trade', positionId: row.id })} onDetails={showDetails} /></> : <div className="space-y-3">{page && tradeRows(page.items)}
        {page && <RecordPager total={page.total} size={size} offset={offset} disabled={busy || loading} onOffset={setOffset} onSize={setSize} />}
      </div>}
    </> : null}
    <Dialog open={Boolean(modal)} onOpenChange={open => { if (!open && !busy) setModal(null) }}><DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>{modal?.kind === 'accounts' ? '账户设置与现金核对' : modal?.kind === 'prices' ? '批量更新参考现价' : modal?.kind === 'link' ? '关联现有投资账户' : modal?.kind === 'cash' ? '核对投资账户可用现金' : modal?.kind === 'goals' ? '设置持仓目标' : modal?.kind === 'position' ? '投资品种及参考现价' : modal?.kind === 'delete' ? '确认删除投资交易登记' : '登记投资交易'}</DialogTitle><DialogDescription>独立投资台账 · 按关联账户币种登记</DialogDescription></DialogHeader>{error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {data && modal ? modal.kind === 'accounts' ? <InvestmentAccountSettings accounts={accounts} busy={busy} onCash={row => setModal({ kind: 'cash', row })} /> : modal.kind === 'prices' ? <InvestmentBatchPrices positions={positions} busy={busy} onSave={(items, request_id) => void mutate(() => updateInvestmentPrices(token, { items, request_id }))} /> : modal.kind === 'link' ? <InvestmentLinkForm data={data} busy={busy} onSave={(id, request) => void mutate(() => linkInvestmentAccount(token, id, request))} /> : modal.kind === 'position' ? <InvestmentPositionForm data={data} old={modal.row} account={account === 'all' ? undefined : account} busy={busy} onSave={(draft, request) => void mutate(() => modal.row ? updateInvestmentPosition(token, modal.row.id, { ...draft, request_id: request, revision: modal.row.revision }) : createInvestmentPosition(token, { ...draft, request_id: request }))} /> : modal.kind === 'trade' ? <InvestmentTradeForm data={data} old={modal.row} initialPosition={modal.positionId} account={account === 'all' ? undefined : account} busy={busy} onSave={(draft, request) => void mutate(() => modal.row ? updateInvestmentTrade(token, modal.row.id, { ...draft, request_id: request, revision: modal.row.revision }) : createInvestmentTrade(token, { ...draft, request_id: request }))} /> : modal.kind === 'goals' ? <InvestmentGoalsForm row={modal.row} busy={busy} onSave={(targetAmount, targetQuantity, request) => void mutate(() => setInvestmentGoals(token, modal.row.id, { target_amount: targetAmount, target_quantity: targetQuantity, request_id: request, revision: modal.row.revision }))} /> : modal.kind === 'cash' ? <InvestmentCashForm row={modal.row} busy={busy} onSave={(value, date, request) => void mutate(() => setInvestmentCash(token, modal.row.id, { amount: value, as_of: date, request_id: request, revision: modal.row.revision }))} /> : <div className="space-y-3 text-sm"><p>删除此笔{actionNames[modal.row.action]}登记并重算持仓。若会导致后续卖出缺少买入成本，本次删除将被拒绝。</p><Button disabled={busy} onClick={() => void mutate(() => deleteInvestmentTrade(token, modal.row.id, { request_id: modal.request, revision: modal.row.revision }))}>确认删除登记</Button></div> : null}
    </DialogContent></Dialog>
    <Dialog open={Boolean(details)} onOpenChange={open => { if (!open) setDetails(null) }}><DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>{details?.name} · 交易明细</DialogTitle><DialogDescription>{details?.account_name} · 数量 {units(details?.quantity)} · 累计盈亏 {amount(details?.total_gain, details?.currency || 'CNY')}</DialogDescription></DialogHeader>{detailError ? <p className="text-destructive">交易读取失败，请关闭后重试。</p> : detailPage ? <>
      {tradeRows(detailPage.items, true)}
      <RecordPager total={detailPage.total} size={detailSize} offset={detailOffset} disabled={busy} onOffset={setDetailOffset} onSize={setDetailSize} />
    </> : <p>正在读取交易…</p>}</DialogContent></Dialog>
  </div>
}
