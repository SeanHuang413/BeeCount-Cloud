import { RecordIcon } from '../sean_shared/RecordIcon'
import { financeRequestId } from '../sean_finance/financeRequestId'
import { useRef, useState } from 'react'
import type { InvestmentGoalProgress, InvestmentPosition } from '@beecount/api-client'
import { Button, Input } from '@beecount/ui'
import { ReportHelp } from '../../lib/ReportHelp'
import { amount, units } from './format'

export const goalBarPercent = (percent: number) => Math.min(100, Math.max(0, percent))

function GoalProgress({ title, progress, format }: { title: string; progress: InvestmentGoalProgress; format: (value: number) => string }) {
  return <div className="space-y-2"><div className="flex flex-wrap justify-between gap-2 text-sm"><span>{title} {format(progress.target)}</span><span className="font-medium">{progress.percent}% · {progress.met ? '已完成' : '进行中'}</span></div><div role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={goalBarPercent(progress.percent)} aria-valuetext={`${progress.percent}%，${progress.met ? '已完成' : '进行中'}`} className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${goalBarPercent(progress.percent)}%` }} /></div><p className="text-xs text-muted-foreground">当前 {format(progress.completed)} · {progress.met ? `超出目标 ${format(Math.max(0, progress.completed - progress.target))}` : `还需 ${format(progress.remaining)}`}</p></div>
}

export function InvestmentGoals({ row, busy, onEdit }: { row: InvestmentPosition; busy: boolean; onEdit: () => void }) {
  const goals = row.goal_progress || { amount: null, quantity: null }
  const configured = Boolean(goals.amount || goals.quantity)
  return <div className="space-y-3 rounded-lg border bg-muted/20 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">投资目标</span><div className="flex items-center gap-1"><Button size="sm" variant="outline" disabled={busy || row.review_required} onClick={onEdit}>{configured ? '调整目标' : '设置目标'}</Button><ReportHelp label="持仓目标说明" text="数量按当前持仓计算；金额按剩余持仓成本计算，含买入费用。卖出按比例扣减成本，清仓归零。现金分红和行情涨跌不增加目标进度。" /></div></div>
    <p className="text-xs text-muted-foreground">当前 {units(row.quantity)} 股／份 · 成本 {amount(row.holding_cost, row.currency)}</p>
    {goals.amount ? <GoalProgress title="持仓金额目标" progress={goals.amount} format={value => amount(value, row.currency)} /> : null}
    {goals.quantity ? <GoalProgress title="持仓数量目标" progress={goals.quantity} format={value => `${units(value)} 股／份`} /> : null}
  </div>
}

export function InvestmentGoalsForm({ row, busy, onSave }: { row: InvestmentPosition; busy: boolean; onSave: (amount: string | null, quantity: string | null, request: string) => void }) {
  const request = useRef(financeRequestId())
  const [targetAmount, setAmount] = useState(row.target_amount == null ? '' : String(row.target_amount))
  const [targetQuantity, setQuantity] = useState(row.target_quantity == null ? '' : String(row.target_quantity))
  return <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (!busy) onSave(targetAmount || null, targetQuantity || null, request.current) }}>
    <p className="text-sm"><RecordIcon kind="investment" account={{ name: row.account_name, account_type: "investment" }} />{row.name} · {row.account_name} · {row.currency}</p>
    <p className="text-xs text-muted-foreground">当前成本 {amount(row.holding_cost, row.currency)} · 持有 {units(row.quantity)} 股／份</p>
    <label className="block text-sm">持仓金额目标（{row.currency}，按成本）<Input aria-label="持仓金额目标" type="number" min="0.01" step="0.01" placeholder="选填，例如 50000" value={targetAmount} onChange={event => setAmount(event.target.value)} /></label>
    <label className="block text-sm">持仓数量目标（股／份）<Input aria-label="持仓数量目标" type="number" min="0.00000001" step="any" placeholder="选填，例如 1000" value={targetQuantity} onChange={event => setQuantity(event.target.value)} /></label>
    <p className="text-xs text-muted-foreground">留空清除目标；设置目标不生成交易。</p>
    <Button type="submit" disabled={busy}>{busy ? '正在保存…' : targetAmount || targetQuantity ? '保存投资目标' : '清除投资目标'}</Button>
  </form>
}
