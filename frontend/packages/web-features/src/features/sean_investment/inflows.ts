import { fetchInvestments, fetchInvestmentTrades, type InvestmentPosition, type InvestmentTrade } from '@beecount/api-client'

// The API stores quantity and price at eight decimal places; round gross once,
// in integer arithmetic, using the same positive half-up rule as the backend.
export function purchaseCents(quantity: number, price: number, fee: number) {
  const scaled = (value: number) => BigInt(value.toFixed(8).replace('.', ''))
  return Number((scaled(quantity) * scaled(price) + 50000000000000n) / 100000000000000n) + Math.round(fee * 100)
}

export function monthlyInvestmentInflows(trades: InvestmentTrade[], positions: InvestmentPosition[], months: string[],
  account: string, currency: string, timezone: string, now = new Date()) {
  const byId = new Map(positions.map(row => [row.id, row]))
  const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone })
  const sums = new Map(months.map(month => [month, 0]))
  const changes = new Map(months.map(month => [month, 0]))
  let opening = 0
  let unmatched = 0
  for (const trade of trades) {
    if (trade.deleted || !['buy', 'rights', 'sell'].includes(trade.action)) continue
    const at = new Date(trade.happened_at)
    if (at > now) continue
    if (Number.isNaN(at.valueOf())) { unmatched++; continue }
    const month = formatter.format(at).slice(0, 7)
    if (!months.length || month > months[months.length - 1]) continue
    const position = byId.get(trade.position_id)
    if (!position) { unmatched++; continue }
    if (position.currency !== currency || (account !== 'all' && position.account_link_id !== account)) continue
    const buying = trade.action !== 'sell'
    const amount = buying ? purchaseCents(trade.quantity, trade.unit_price, trade.fee)
      : -(purchaseCents(trade.quantity, trade.unit_price, 0) - Math.round(trade.fee * 100))
    if (month < months[0]) { opening += amount; continue }
    if (buying) sums.set(month, sums.get(month)! + amount)
    changes.set(month, changes.get(month)! + amount)
  }
  let running = opening
  return { unmatched, opening: unmatched ? null : opening / 100, points: months.map(month => {
    running += changes.get(month)!
    return { month, net: unmatched ? null : running / 100, investment: unmatched ? null : sums.get(month)! / 100 }
  }) }
}

export async function readInvestmentInflows(token: string, asOf: string, live: () => boolean) {
  const fetchPage = (offset:number) => fetchInvestmentTrades(token, {date_to:asOf,offset,limit:200})
  const [workspace,first] = await Promise.all([fetchInvestments(token),live() ? fetchPage(0) : null])
  const trades: InvestmentTrade[] = []
  if (!first) return {workspace,trades,truncated:false,asOf}
  const seen = new Set<string>()
  const limit = first.limit
  if (!Number.isInteger(limit) || limit <= 0) throw new Error('Invalid investment page size')
  const total = first.total
  const target = Math.min(total,10000)
  let truncated = first.total > target
  function append(page:Awaited<ReturnType<typeof fetchPage>>, offset:number) {
    if (page.total !== total || page.items.length !== Math.min(limit,total-offset)) truncated = true
    for (const row of page.items.slice(0,target-offset)) {
      if (seen.has(row.id)) { truncated = true; continue }
      seen.add(row.id)
      trades.push(row)
    }
  }
  append(first,0)
  for (let offset=limit; live() && offset<target; offset+=3*limit) {
    const offsets = [offset,offset+limit,offset+2*limit].filter(n=>n<target)
    const pages = await Promise.all(offsets.map(fetchPage))
    if (!live()) break
    pages.forEach((page,i)=>append(page,offsets[i]))
  }
  return { workspace, trades, truncated, asOf }
}
