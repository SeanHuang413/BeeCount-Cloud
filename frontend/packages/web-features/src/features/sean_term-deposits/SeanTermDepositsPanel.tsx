import { termRequestId } from './termRequestId'
import { useCallback, useEffect, useRef, useState } from 'react'
import { closeSeanTermDeposit, createSeanTermDeposit, fetchSeanTermDeposits, fetchSeanTermEvents, renewSeanTermDeposit, updateSeanTermDeposit, type ReadLedger, type SeanTermClosure, type SeanTermData, type SeanTermDeposit, type SeanTermDraft, type SeanTermEvent, type SeanTermRenewal } from '@beecount/api-client'
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Tabs, TabsList, TabsTrigger, TabsContent } from '@beecount/ui'
import { ReportHelp } from '../../lib/ReportHelp'
import { financeMoney as money } from '../sean_finance/format'
import { summarizeTerms } from './calculations'
import { maturityStyle } from './maturityStyle'
import { availableTerms, filterTerms, termName } from './filters'
import { TermLabelBadge } from './TermLabelBadge'
import { TermDepositFilters } from './TermDepositFilters'
import { TermDepositList } from './TermDepositList'
import { TermDepositForm } from './TermDepositForm'
import { useInterestPosting } from './InterestPosting'
import { sortTermDeposits } from './labels'
import { TermMaturityDistribution } from './TermMaturityDistribution'
import { TermInterestReport } from './TermInterestReport'
import { TermLabelManager } from './TermLabelManager'
import { TermLabelDetails, TermLabelSummary, type LabelSelection } from './TermLabelSummary'

type Modal = { kind: 'new' } | { kind: 'edit' | 'renew' | 'close'; row: SeanTermDeposit; action?: SeanTermClosure['action'] }

function CloseForm({ row, action, busy, onSave, token, ledger }: { token: string; ledger: ReadLedger | null; row: SeanTermDeposit; action: SeanTermClosure['action']; busy: boolean; onSave: (body: SeanTermClosure) => void }) {
  const [requestId] = useState(termRequestId)
  const [interest, setInterest] = useState(String(action === 'withdraw' ? row.expected_interest ?? 0 : 0)), [note, setNote] = useState('')
  const posting = useInterestPosting(token, ledger, row.currency, interest)
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (busy || (action !== 'cancel' && !posting.valid)) return; onSave({ ...posting.payload, request_id: requestId, revision: row.revision, action, actual_interest: action === 'cancel' ? '0' : interest, note }) }}>
    <p className="text-sm">{row.title} · 本金 {money(row.principal, row.currency)}</p>
    <p className="text-sm text-muted-foreground">{action === 'cancel' ? '仅撤销错误登记，原账户余额不变，历史记录保留。' : '本金回到参考活期部分，不重复记收入或转账；实际到账利息默认自动生成收入并增加账户余额。'}</p>
    {action === 'withdraw' ? <p className="text-xs text-muted-foreground">已按预计利息预填，请核对银行实际到账金额。</p> : null}
    {action !== 'cancel' ? <><label className="block space-y-1 text-sm">实际到账利息<Input aria-label="支取实际利息" type="number" min="0" step="0.01" required value={interest} onChange={e => setInterest(e.target.value)} /></label>{posting.fields}</> : null}
    <Input aria-label="处理备注" placeholder="处理备注" value={note} maxLength={500} onChange={e => setNote(e.target.value)} />
    <Button disabled={busy || (action !== 'cancel' && !posting.valid)} type="submit">{busy ? '正在保存…' : '确认处理'}</Button>
  </form>
}

export function SeanTermDepositsPanel({ token, mode, ledger = null }: { token: string; mode: 'summary' | 'management'; ledger?: ReadLedger | null }) {
  const [summaryView, setSummaryView] = useState<'labels' | 'accounts' | 'maturity' | 'interest'>('labels')
  const [data, setData] = useState<SeanTermData | null>(null)
  const [error, setError] = useState(''), [loading, setLoading] = useState(false), [busy, setBusy] = useState(false)
  const [modal, setModal] = useState<Modal | null>(null)
  const [bank, setBank] = useState('all'), [status, setStatus] = useState('active')
  const [term, setTerm] = useState('all')
  const [label, setLabel] = useState('all'), [manageLabels, setManageLabels] = useState(false)
  const [labelDetails, setLabelDetails] = useState<LabelSelection | null>(null)
  const [historyId, setHistoryId] = useState<string | null>(null), [events, setEvents] = useState<SeanTermEvent[] | null>(null)
  const [historyError, setHistoryError] = useState(false)
  const generation = useRef(0), guard = useRef(false)
  const load = useCallback(async () => { const request = ++generation.current; setLoading(true); setError(''); try { const rows = await fetchSeanTermDeposits(token); if (request === generation.current) setData(rows) } catch { if (request === generation.current) { setData(null); setError('定期资料加载失败，请刷新重试。') } } finally { if (request === generation.current) setLoading(false) } }, [token])
  useEffect(() => { setData(null); void load(); return () => { generation.current++ } }, [load])
  useEffect(() => { let live = true; setEvents(null); setHistoryError(false); if (historyId) fetchSeanTermEvents(token, historyId).then(rows => { if (live) setEvents(rows) }).catch(() => { if (live) setHistoryError(true) }); return () => { live = false } }, [historyId, token])
  const mutate = async (work: () => Promise<unknown>) => {
    if (guard.current) return; guard.current = true; setBusy(true); setError('')
    const request = generation.current
    try { await work(); window.dispatchEvent(new Event('sean-term-changed')); if (request === generation.current) { setModal(null); await load() } }
    catch (e) { if (request === generation.current) setError(`操作未完成：${e instanceof Error ? e.message : '请刷新并核对存单状态'}`) }
    finally { guard.current = false; if (generation.current === request || generation.current === request + 1) setBusy(false) }
  }
  const items = data?.items || [], accounts = data?.accounts || [], termLabels = data?.labels || []
  useEffect(() => {
    if (data && term !== 'all' && !data.items.some(row => row.term_months === Number(term))) setTerm('all')
  }, [data, term])
  const bankItems = bank === 'all' ? items : items.filter(row => row.bank_name === bank)
  const selected = filterTerms(items, bank, label, mode === 'management' ? term : 'all')
  const rows = sortTermDeposits(selected.filter(row => status === 'all' || (status === 'due' ? row.due : row.status === status)))
  const totals = summarizeTerms(selected)
  const summary = mode === 'summary'
  return <div className="mx-auto max-w-[1440px] space-y-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-bold">{summary ? '定期汇总' : '存单列表'}</h1>{summary ? <p className="mt-1 text-sm text-muted-foreground">定期本金属于现有账户余额；确认续存或支取时，可自动记入实际利息收入。</p> : null}</div><div className="flex flex-wrap gap-2">{!summary ? <Button variant="outline" disabled={loading || busy} onClick={() => setManageLabels(true)}>管理标签</Button> : null}<Button variant="outline" disabled={loading || busy} onClick={() => void load()}>刷新资料</Button>{!summary ? <><Button disabled={loading || busy || !accounts.length} onClick={() => setModal({ kind: 'new' })}>登记定期</Button><ReportHelp label="定期登记说明" text="定期本金属于现有账户余额，不重复增加资产。确认续存或支取后，可自动记入实际利息收入。银行取自已有储蓄账户。" /></> : null}</div></div>
    {error && !modal ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}{loading ? <p className="text-sm text-muted-foreground">正在读取账户及存单…</p> : null}
    {data && summary ? <p className="text-xs text-muted-foreground">个人账户范围 · 共 {items.length} 张登记 · 更新于 {new Date(data.as_of).toLocaleString()}。银行来自现有账户银行信息，未设置时按账户名称展示。</p> : null}
    {summary ? <div className="flex flex-wrap items-center gap-3"><label className="flex flex-wrap items-center gap-2 text-sm">银行<select aria-label="筛选银行" className="h-9 max-w-full rounded-md border bg-background px-2" value={bank} onChange={e => setBank(e.target.value)}><option value="all">全部银行／账户</option>{[...new Set([...accounts.map(a => a.bank_name), ...items.map(d => d.bank_name)])].map(name => <option key={name}>{name}</option>)}</select></label><label className="flex items-center gap-2 text-sm">标签<select aria-label="筛选定期标签" className="h-9 max-w-full rounded-md border bg-background px-2" value={label} onChange={e => setLabel(e.target.value)}><option value="all">全部标签</option><option value="unclassified">未分类</option>{termLabels.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{label !== 'all' ? <TermLabelBadge name={termLabels.find(item => item.id === label)?.name} /> : null}{!summary ? <label className="flex items-center gap-2 text-sm">存期<select aria-label="筛选定期存期" className="h-9 max-w-full rounded-md border bg-background px-2" value={term} onChange={e => setTerm(e.target.value)}><option value="all">全部存期</option>{availableTerms(items).map(months => <option key={months} value={String(months)}>{termName(months)}</option>)}</select></label> : null}</div> : data ? <TermDepositFilters data={data} value={{ bank, label, term, status }} count={rows.length} disabled={busy} onChange={patch => { if (patch.bank !== undefined) setBank(patch.bank); if (patch.label !== undefined) setLabel(patch.label); if (patch.term !== undefined) setTerm(patch.term); if (patch.status !== undefined) setStatus(patch.status) }} /> : null}
    {summary ? <><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{totals.map(total => <Card key={total.currency}><CardHeader><CardDescription>{total.currency} · {total.count} 张存续存单</CardDescription><CardTitle>{money(total.principal, total.currency)}</CardTitle></CardHeader><CardContent className="space-y-1 text-sm"><p>预计利息 {total.unconfirmed ? '待确认' : money(total.interest, total.currency)}</p><p>预计本息 {total.unconfirmed ? '待确认' : money(total.principal + total.interest, total.currency)}</p>{total.unconfirmed ? <p className="text-amber-700 dark:text-amber-400">{total.unconfirmed} 张存单利息待银行确认，暂不汇总预计本息。</p> : null}{total.review ? <p className="text-destructive">其中 {total.review} 张存单需要核对。</p> : null}</CardContent></Card>)}</div>
      <Tabs><TabsList role="group" aria-label="定期汇总分析">{([['labels', '标签汇总'], ['accounts', '银行账户'], ['maturity', '到期分析'], ['interest', '实际利息']] as const).map(([view, title]) => <TabsTrigger key={view} active={summaryView === view} aria-pressed={summaryView === view} onClick={() => setSummaryView(view)}>{title}</TabsTrigger>)}</TabsList>
      {summaryView === 'labels' ? <TabsContent><TermLabelSummary items={selected} onSelect={setLabelDetails} /></TabsContent> : null}
      {summaryView === 'interest' ? <TabsContent><TermInterestReport token={token} refresh={data?.as_of || ''} bank={bank} labelId={label} /></TabsContent> : null}
      {summaryView === 'accounts' ? <TabsContent>
      <Card><CardHeader><CardTitle>银行账户拆分 <ReportHelp label="账户拆分说明" text="账户总余额保持官方原值。参考活期＝账户总余额－仍存续的定期本金。到期但未确认处理的存单仍保留本金占用。预计利息不计入账户总额。" /></CardTitle><CardDescription>账户拆分按完整账户计算，包含所有标签的存续本金。</CardDescription></CardHeader><CardContent className="space-y-3">{accounts.filter(a => bank === 'all' || a.bank_name === bank).map(a => <div key={a.id} className="rounded-lg border p-3"><p className="font-medium">{a.name} <small className="text-muted-foreground">{a.currency}</small></p><div className="mt-2 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3"><span>账户总额 {money(a.balance, a.currency)}</span><span>其中定期 {money(a.term_principal, a.currency)}</span><span className={a.cash_balance == null || a.cash_balance < 0 ? 'text-destructive' : ''}>参考活期 {a.cash_balance == null ? '币种改变，待核对' : money(a.cash_balance, a.currency)}</span></div></div>)}{!accounts.length ? <p className="text-sm text-muted-foreground">没有可选银行储蓄账户，请在原账户设置中维护银行信息。</p> : null}</CardContent></Card>
      </TabsContent> : null}
      {summaryView === 'maturity' ? <TabsContent className="space-y-4"><Card><CardHeader><CardTitle>近期到期存单</CardTitle><CardDescription>已到期未处理，以及未来 30 天到期的存单；不会自动支取或续存。</CardDescription></CardHeader><CardContent>{sortTermDeposits(selected.filter(row => row.status === 'active' && row.days_remaining <= 30)).map(row => <div className={`mb-2 flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-sm ${maturityStyle(row).card}`} key={row.id}><span>{row.title} · {row.account_name}<small className={`mt-1 block w-fit ${maturityStyle(row).badge}`}>{row.maturity_date} · {row.due ? '已到期，待确认' : `还剩 ${row.days_remaining} 天`}</small></span><span>{money(row.principal, row.currency)}</span></div>)}{!selected.some(row => row.status === 'active' && row.days_remaining <= 30) ? <p className="text-sm text-muted-foreground">暂无近期到期存单。</p> : null}</CardContent></Card><TermMaturityDistribution items={selected} /></TabsContent> : null}
      </Tabs></> : <>

      <TermDepositList rows={rows} busy={busy} onHistory={setHistoryId} onAction={(row, action) => { if (action === 'edit' || action === 'renew') setModal({ kind: action, row }); else setModal({ kind: 'close', row, action }) }} />
    </>}
    <Dialog open={Boolean(modal)} onOpenChange={open => { if (!open && !busy) setModal(null) }}><DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>{modal?.kind === 'new' ? '登记已有定期' : modal?.kind === 'renew' ? '到期续存与追加' : modal?.kind === 'edit' ? '修改存单资料' : '确认存单处理'}</DialogTitle><DialogDescription>本金不重复计入资产。确认实际利息后默认自动生成收入；已入账的利息请选择不再生成。</DialogDescription></DialogHeader>{error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}{modal?.kind === 'close' ? <CloseForm token={token} ledger={ledger} key={modal.row.id + modal.action} row={modal.row} action={modal.action!} busy={busy} onSave={body => void mutate(() => closeSeanTermDeposit(token, modal.row.id, body))} /> : modal ? <TermDepositForm labels={termLabels} onManageLabels={() => setManageLabels(true)} token={token} ledger={ledger} key={modal.kind + ('row' in modal ? modal.row.id : '')} accounts={accounts} old={'row' in modal ? modal.row : undefined} renew={modal.kind === 'renew'} busy={busy} onSave={body => void mutate(() => modal.kind === 'new' ? createSeanTermDeposit(token, body as SeanTermDraft) : modal.kind === 'renew' ? renewSeanTermDeposit(token, modal.row.id, body as SeanTermRenewal) : updateSeanTermDeposit(token, modal.row.id, { ...body as SeanTermDraft, revision: modal.row.revision }))} /> : null}</DialogContent></Dialog>
    <TermLabelDetails selection={labelDetails} items={bankItems} onClose={() => setLabelDetails(null)} />
    <TermLabelManager key={String(manageLabels)} token={token} labels={termLabels} open={manageLabels} onOpenChange={setManageLabels} onChanged={load} />
    <Dialog open={Boolean(historyId)} onOpenChange={open => { if (!open) setHistoryId(null) }}><DialogContent className="max-h-[80vh] max-w-xl overflow-y-auto"><DialogHeader><DialogTitle>存单操作历史</DialogTitle><DialogDescription>保留登记、修改、支取和续存记录；续存会生成关联的新存单。</DialogDescription></DialogHeader>{historyError ? <p className="text-destructive">历史加载失败，请关闭后重试。</p> : events ? events.map(event => <div key={event.id} className="space-y-1 border-b py-3 text-sm"><p className="font-medium">{{ create: '登记存单', update: '修改资料', renew: '到期续存', withdraw: '本金转回', early_withdraw: '提前支取', cancel: '撤销登记' }[event.action] || event.action}</p><p className="text-xs text-muted-foreground">{new Date(event.created_at).toLocaleString()}</p><p>{event.payload.after.title} · {money(event.payload.after.principal, event.payload.after.currency)} · <TermLabelBadge name={event.payload.after.label_name} /></p><p className="text-xs">{event.payload.after.start_date} 至 {event.payload.after.maturity_date} · 年利率 {event.payload.after.annual_rate}%</p>{event.payload.before ? <p className="text-xs text-muted-foreground">操作前本金 {money(event.payload.before.principal, event.payload.before.currency)} · 利率 {event.payload.before.annual_rate}%</p> : null}{event.payload.top_up != null ? <p>追加 {event.payload.top_up} · 转存利息 {event.payload.roll_interest}</p> : null}{event.payload.actual_interest != null ? <p>实际利息 {event.payload.actual_interest} · {event.payload.interest_income ? event.interest_review?.status && event.interest_review.status !== 'matched' ? "关联收入待核对" : "曾自动生成收入" : "未新增收入"}</p> : null}{event.interest_review && event.interest_review.status !== 'matched' ? <p role="alert" className="text-destructive">{event.interest_review.reasons.join('；')}。原操作记录保留，请在原账本核对，不会自动补记。</p> : null}{event.payload.interest_income ? <p className="text-xs text-muted-foreground">入账日期 {event.payload.interest_income.date} · 交易编号 {event.payload.interest_income.transaction_id}</p> : null}</div>) : <p>正在读取历史…</p>}</DialogContent></Dialog>
  </div>
}
