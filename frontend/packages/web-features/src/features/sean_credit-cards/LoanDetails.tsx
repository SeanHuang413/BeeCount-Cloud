import { RecordIcon } from '../sean_shared/RecordIcon'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@beecount/ui'
import type { AnalyzedCard } from './analysis'
import { money, monthKey } from './plans'

export function LoanDetails({card,close}:{card:AnalyzedCard;close:()=>void}) {
  const plan=card.plan
  if (!plan?.loanCycles) return null
  const months=[...plan.loanCycles.keys()].filter(m=>m<=plan.month).sort().reverse()
  return <Dialog open onOpenChange={open=>{if(!open) close()}}>
    <DialogContent className="flex max-h-[90dvh] w-[95vw] max-w-xl flex-col overflow-hidden p-4">
      <DialogTitle className="pr-7"><RecordIcon kind="account" account={card.account} />{card.account.name} · 还款明细</DialogTitle>
      <DialogDescription>{card.currency} · 按还款月列出本期和往期，转入和直接记入贷款账户的收入（含贴息）合计抵扣</DialogDescription>
      <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain text-sm tabular-nums">
        {months.map(month=>{
          const cycle=plan.loanCycles!.get(month)!
          return <section key={month} className="space-y-2 rounded-xl border p-3">
            <h3 className="font-semibold"><RecordIcon kind="month" />{month} {month===plan.month?'· 本期':''}</h3>
            <p>应还 {money(cycle.total)} · 还款 {cycle.incomplete?'流水不全':money(cycle.transfers)}</p>
            {cycle.correction!=null && <p>手动校正为 {money(cycle.correction)}</p>}
            {cycle.records.map(tx=><p key={JSON.stringify([tx.ledger_id,tx.id])} className="break-words text-xs text-muted-foreground">
              <RecordIcon kind={tx.tx_type} />{tx.tx_type==='income'?'收入抵扣':'转入'} · {new Date(tx.happened_at).toLocaleDateString()} · {tx.from_account_name || tx.account_name} · {tx.ledger_name} · {money(Math.round(tx.amount*100))}
              {monthKey(new Date(tx.happened_at))===month && new Date(tx.happened_at).getDate()>(card.account.payment_due_day??31) && ' · 还款日后按金额匹配'}
            </p>)}
            {plan.progress.map(({plan:p,rows},i)=>{
              const r=rows.find(row=>row.month===month)
              if (!r) return null
              return <div key={i} className="space-y-1 border-t pt-2">
                <strong className="break-all"><RecordIcon kind="plan" />{p.name} · 第 {r.index}/{p.terms} 期</strong>
                <p>应还 {money(r.amount)}{p.method!=='fixed' && ' · 本金 '+money(r.principal)+' · 利息/费用 '+money(r.interest)}</p>
                {r.unknown ? <p>流水不完整或币种不符，已还和剩余金额待核对</p> :
                  <p>{r.manual?'手动已还':r.inferred?'推算已还':'已还'} {money(r.paid)} · 剩余 {money(r.amount-r.paid)}</p>}
                {plan.pastDueMonths.has(month) && !r.unknown && r.paid<r.amount && <p className="text-xs text-destructive">{cycle.correction!=null?'校正金额不足':!cycle.records.length?'未找到本期还款':r.paid?'仅部分抵扣':'还款已分配至其他计划'} · 差额 {money(r.amount-r.paid)}</p>}
              </div>
            })}
          </section>
        })}
      </div>
    </DialogContent>
  </Dialog>
}
