import type { InvestmentTrade as Trade } from '@beecount/api-client'

// Quantities and prices have up to eight decimals. Round monetary totals once per order.
const scale = 100000000n
const fixed = (n: number) => BigInt(n.toFixed(8).replace('.', ''))
const divide = (a: bigint, b: bigint) => (a + b / 2n) / b
const shares = (n: bigint) => Number(n) / Number(scale)
function lot(trade: Trade) {
  const size = fixed(trade.quantity)
  const gross = divide(size * fixed(trade.unit_price), scale * scale / 100n)
  const fee = BigInt(Math.round(trade.fee * 100))
  let used = 0n
  return {
    trade, size, gross, fee, recurring: false, left: () => size - used,
    take(q: bigint) {
      // Differences of cumulative allocations preserve the final cent on partial fills.
      const allocate = (total: bigint) => divide(total * (used + q), size) - divide(total * used, size)
      const part = { gross: allocate(gross), fee: allocate(fee) }
      used += q
      return part
    },
  }
}

export type Pair = {
  buy: Trade; sell: Trade; reverse: boolean; quantity: number
  cents: number; fees: number; completed: string; restored: boolean
}

function regularBuys(group: ReturnType<typeof lot>[]) {
  return group.length === 3 && (group.every(l => l.size === group[0].size)
    || (group[0].gross > 0n && group.every(l => l.gross === group[0].gross)))
}

type Run = { buy: boolean; orders: Trade[]; size: bigint }

// Match a suffix of one direction to a prefix of the opposite direction.
// Equal cumulative quantities mean the holding returned to its starting level.
// Scan adjacent runs without searching combinations of individual lots.
function restorationPlan(rows: Trade[]) {
  const starts = new Map<Trade, Trade>()
  const partial = new Map<Trade, bigint>()
  let runs: Run[] = []
  function flush() {
    let consumed = 0
    for (let i = 0; i + 1 < runs.length; i++) {
      const a = runs[i], b = runs[i + 1], next = runs[i + 2]
      const ends = new Map<bigint, number>()
      let sum = 0n
      for (const [index, t] of b.orders.entries()) {
        sum += fixed(t.quantity)
        ends.set(sum, index)
      }
      // At a savings peak both directions can be exact. Prefer the full
      // sale and buyback over consuming earlier contributions on the way down.
      if (a.buy && a.orders.length - consumed >= 3 && next) {
        let bought = 0n
        for (const t of next.orders) {
          bought += fixed(t.quantity)
          if (bought >= b.size) break
        }
        if (bought === b.size) {
          consumed = 0
          continue
        }
        partial.set(b.orders[0], b.size)
      }
      let suffix = 0n, used = 0, usedStart = 0
      for (let j = a.orders.length - 1; j >= consumed; j--) {
        suffix += fixed(a.orders[j].quantity)
        if (suffix > b.size) break
        const end = ends.get(suffix)
        if (end !== undefined) {
          usedStart = j
          used = end + 1
        }
      }
      // A return to a level inside an established equal-size/equal-value
      // contribution series is weak evidence of a separate forward trade.
      if (used && a.buy && usedStart > consumed) {
        for (let j = Math.max(consumed, usedStart - 2); j < usedStart && j + 2 < a.orders.length; j++) {
          const group = a.orders.slice(j, j + 3).map(lot)
          if (regularBuys(group)) used = 0
        }
      }
      if (used) {
        starts.set(a.orders[usedStart], b.orders[used - 1])
        partial.delete(b.orders[0])
      }
      consumed = used
    }
    runs = []
  }
  let held = 0n
  for (const t of rows) {
    if (t.deleted || t.action === 'fee' || t.action === 'dividend') continue
    const q = fixed(t.quantity)
    if (t.action !== 'buy' && t.action !== 'sell') {
      flush()
      held = t.action === 'split' ? q : held + q
      continue
    }
    const buy = t.action === 'buy'
    held += buy ? q : -q
    if (!held) { flush(); continue }
    if (runs[runs.length - 1]?.buy !== buy) runs.push({ buy, orders: [], size: 0n })
    const run = runs[runs.length - 1]
    run.orders.push(t)
    run.size += q
  }
  flush()
  return { starts, partial }
}

// Input is chronological, scoped to a single position.
export function roundTrips(rows: Trade[]) {
  const pending: ReturnType<typeof lot>[] = []
  const plan = restorationPlan(rows)
  let until: Trade | undefined
  let floor = 0
  // Only whole buys can establish a regular contribution pattern. A buy
  // used to close a reverse leg must never reclassify a completed pair.
  const recent: ReturnType<typeof lot>[] = []
  let contributions = 0
  const pairs: Pair[] = []
  let held = 0n, cycle = 0n, invested = 0n, special = false
  for (const t of rows) {
    if (t.deleted) continue
    const q = fixed(t.quantity)
    const buy = t.action === 'buy'
    if (!buy && t.action !== 'sell') {
      if (t.action === 'fee' || t.action === 'dividend') continue
      // Corporate actions change share basis. Avoid pairing across the boundary.
      held = t.action === 'split' ? q : held + q
      pending.length = 0
      recent.length = 0
      special = true
      continue
    }
    const opening = held === 0n
    held += buy ? q : -q
    if (held < 0n || q <= 0n) throw new Error('交易顺序或数量异常')
    if (!buy) recent.length = 0
    // Liquidation ends the cycle BEFORE allocating any part of the sale.
    if (!held) {
      pending.length = 0
      cycle = invested = 0n
      contributions = 0
      special = false
      continue
    }
    const current = lot(t)
    invested += (buy ? current.gross : -current.gross) + current.fee
    const end = plan.starts.get(t)
    if (end) {
      until = end
      recent.length = 0
      // Earlier buys form the baseline for a recovered reverse leg.
      if (!buy && pending[0]?.trade.action === 'buy') pending.length = 0
      floor = pending.length
    } else if (!until && plan.partial.has(t) && pending.length >= 2 && pending[0].trade.action === 'buy') {
      const available = pending.reduce((n, l) => n + l.left(), 0n)
      if (available >= plan.partial.get(t)!) pending.length = 0
    }
    if (!until && buy && pending[pending.length - 1]?.trade.action !== 'sell') {
      recent.push(current)
      if (recent.length > 3) recent.shift()
      if (regularBuys(recent)) {
        for (const l of recent) {
          if (!l.recurring) contributions++
          l.recurring = true
        }
        // Only the trailing buys can have acquired this flag.
        while (pending[pending.length - 1]?.recurring) pending.pop()
      }
    }
    if (opening || current.recurring) continue
    while (current.left() && pending.length > floor) {
      const last = pending[pending.length - 1]
      if (last.trade.action === t.action) break
      const size = last.left() < current.left() ? last.left() : current.left()
      const a = last.take(size), b = current.take(size)
      const fees = a.fee + b.fee
      const gain = (buy ? a.gross - b.gross : b.gross - a.gross) - fees
      cycle += gain
      pairs.push({ buy: buy ? t : last.trade, sell: buy ? last.trade : t, reverse: buy, restored: !!until,
        quantity: shares(size), cents: Number(gain), fees: Number(fees), completed: t.happened_at })
      if (!last.left()) pending.pop()
    }
    if (current.left()) pending.push(current)
    if (t === until) {
      until = undefined
      floor = 0
    }
  }
  const reverse = pending[0]?.trade.action === 'sell'
  const comparable = held > 0n && !reverse && !special
  const base = invested + cycle
  const perShare = (cents: bigint) => Number(cents) / 100 / shares(held)
  return {
    pairs, total: pairs.reduce((sum, p) => sum + p.cents, 0), cycle: Number(cycle),
    held: shares(held), reverse, pending: shares(pending.reduce((n, l) => n + l.left(), 0n)),
    special, contributions, reference: comparable ? perShare(base) : null,
    after: comparable ? perShare(invested) : null,
    saving: comparable ? perShare(cycle) : null,
    percent: comparable && base > 0n ? Number(cycle) * 100 / Number(base) : null,
  }
}
