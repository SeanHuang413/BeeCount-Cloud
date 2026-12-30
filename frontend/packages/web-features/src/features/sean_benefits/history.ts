import type { BalanceSheet, BenefitAccount } from '@beecount/api-client'

export function benefitHistory(account: BenefitAccount, month: string) {
  const opening = account.official_opening
  const source = account.official_entries ?? []
  let balance = opening
  const months = new Map<string, { increase: number; decrease: number; balance: number }>()
  let increase = 0, decrease = 0, annual = 0
  // API order is newest first, including the tie-break within a day.
  const entries = source.slice().reverse().map(entry => {
    const key = entry.day.slice(0, 7)
    const bucket = months.get(key) ?? { increase: 0, decrease: 0, balance }
    balance += entry.cents
    if (entry.cents > 0) {
      increase += entry.cents
      bucket.increase += entry.cents
      if (key.startsWith(month.slice(0, 4))) annual += entry.cents
    } else {
      decrease -= entry.cents
      bucket.decrease -= entry.cents
    }
    bucket.balance = balance
    months.set(key, bucket)
    return { entry, account, balance: balance as number | null }
  }).reverse()
  const first = entries[entries.length - 1]?.entry.day.slice(0, 7)
  const consistent = balance === account.balance
  if (!consistent) for (const row of entries) row.balance = null
  return { account, entries, months, increase, decrease, annual, opening, first, consistent,
    up: months.get(month)?.increase ?? 0, down: months.get(month)?.decrease ?? 0 }
}

export type History = ReturnType<typeof benefitHistory>

// A transfer between two funds has two account effects but no group inflow or outflow.
export function internalTransfers(rows: History[]) {
  const amounts = new Map<string, number>()
  for (const row of rows) {
    for (const { entry } of row.entries) {
      if (!entry.internal || !entry.outgoing) continue
      const key = entry.day.slice(0, 7)
      amounts.set(key, (amounts.get(key) ?? 0) - entry.cents)
    }
  }
  return amounts
}

export function benefitSeries(rows: History[], month: string, range: number,
  sheets: Pick<BalanceSheet, 'month' | 'accounts'>[] = []) {
  const monthly = new Map<string, (number | null)[]>()
  for (const sheet of sheets) {
    if (sheet.month >= month) continue
    const accounts = new Map(sheet.accounts.map(a => [a.id, a]))
    const balances = rows.map(({ account }) => {
      const saved = accounts.get(account.id)
      return saved && saved.currency === account.currency && saved.account_type === account.account_type
        ? saved.balance : null
    })
    if (balances.some(value => value != null)) monthly.set(sheet.month, balances)
  }
  const first = rows.map(r => r.first).filter(Boolean).sort()[0]
  const index = (key: string) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5)) - 1
  const end = index(month)
  const start = range === -1 ? end - end % 12 : range ? end - range + 1 : index([first || month, ...monthly.keys()].sort()[0])
  const internal = rows.length > 1 ? internalTransfers(rows) : new Map<string, number>()
  const result = []
  for (let i = end; i >= start; i--) {
    const key = Math.floor(i / 12) + '-' + String(i % 12 + 1).padStart(2, '0')
    const balances: (number | null)[] = []
    let up = -(internal.get(key) ?? 0), down = up
    rows.forEach((r, j) => {
      const bucket = r.months.get(key)
      balances.push(i === end ? r.account.balance / 100 : monthly.get(key)?.[j] ?? null)
      up += bucket?.increase ?? 0
      down += bucket?.decrease ?? 0
    })
    const show = i === end || (first && key >= first)
    result.push({ month: key, balances, up: show ? up / 100 : null, down: show ? down / 100 : null,
      net: show ? (up - down) / 100 : null })
  }
  return result.reverse()
}
