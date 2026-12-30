import { RecordIcon } from '../sean_shared/RecordIcon'
import type { InvestmentAccount } from '@beecount/api-client'
import { Button } from '@beecount/ui'
import { amount } from './format'

export function InvestmentAccountSettings({ accounts, busy, onCash }: { accounts: InvestmentAccount[]; busy: boolean; onCash: (row: InvestmentAccount) => void }) {
  if (!accounts.length) return null
  return <div className="space-y-3 text-sm"><div className="space-y-3">{accounts.map(row => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3"><div><p className="font-medium"><RecordIcon kind="investment" account={{ name: row.name, account_type: "investment" }} />{row.name} · {row.currency}</p><p className="text-xs text-muted-foreground">现金基准 {amount(row.cash_basis, row.currency)}{row.cash_basis_at ? ` · ${new Date(row.cash_basis_at).toLocaleString()}` : ''}</p>{row.review_required ? <p className="text-destructive">关联账户需要核对，请先维护原账户。</p> : null}</div><Button size="sm" variant="outline" disabled={busy || row.review_required} onClick={() => onCash(row)}>核对现金</Button></div>)}</div></div>
}
