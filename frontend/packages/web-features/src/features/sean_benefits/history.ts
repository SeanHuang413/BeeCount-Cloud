import type { BenefitAccount } from '@beecount/api-client'

export function benefitHistory(account: BenefitAccount, month: string) {
  let balance = account.opening
  const months = new Map<string, { increase: number; decrease: number; balance: number }>()
  let increase = 0, decrease = 0, annual = 0
  // API order is newest first, including the tie-break within a day.
  const entries = account.entries.slice().reverse().map(entry => {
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
    return { entry, account, balance }
  }).reverse()
  return { account, entries, months, increase, decrease, annual,
    first: entries[entries.length - 1]?.entry.day.slice(0, 7),
    up: months.get(month)?.increase ?? 0, down: months.get(month)?.decrease ?? 0 }
}

export type History = ReturnType<typeof benefitHistory>

export function benefitSeries(rows: History[], month: string, range: number) {
  const first = rows.map(r => r.first).filter(Boolean).sort()[0]
  const index = (key: string) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5)) - 1
  const end = index(month)
  const start = range === -1 ? end - end % 12 : range ? end - range + 1 : index(first || month)
  const current = rows.map(r => r.account.expected)
  const result = []
  for (let i = end; i >= start; i--) {
    const key = Math.floor(i / 12) + '-' + String(i % 12 + 1).padStart(2, '0')
    const balances: (number | null)[] = []
    let up = 0, down = 0
    rows.forEach((r, j) => {
      const bucket = r.months.get(key)
      const delta = (bucket?.increase ?? 0) - (bucket?.decrease ?? 0)
      const known = r.first && key >= r.first
      const actual = r.account.balance
      const consistent = !r.account.blocked && r.account.expected === actual
      balances.push(i === end ? actual / 100 : known && consistent ? current[j] / 100 : null)
      current[j] -= delta
      up += bucket?.increase ?? 0
      down += bucket?.decrease ?? 0
    })
    const show = i === end || (first && key >= first)
    result.push({ month: key, balances, up: show ? up / 100 : null, down: show ? down / 100 : null,
      net: show ? (up - down) / 100 : null })
  }
  return result.reverse()
}
