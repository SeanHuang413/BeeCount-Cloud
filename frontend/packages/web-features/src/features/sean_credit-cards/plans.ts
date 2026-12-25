import { allocate, type PaymentPart, type PaymentRow } from './allocate'
import type { TransferHistory } from './transfers'
import type { CardPlan, CardSettings } from '@beecount/api-client'

export const methods = { annuity: '等额本息', equal: '等额本金', interest: '先息后本', flat: '等本等息 / 固定手续费', free: '免息分期', fixed: '固定月供' }
export const monthKey = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
export function shift(start: string, offset: number) {
  return monthKey(new Date(+start.slice(0,4), +start.slice(5) - 1 + offset, 1))
}
export function dueDate(month: string, day?: number | null) {
  if (!day) return null
  const last = new Date(+month.slice(0,4), +month.slice(5), 0)
  last.setDate(Math.min(day, last.getDate()))
  return last
}
export function nextMonth(now: Date, day?: number | null) {
  return shift(monthKey(now), day && now.getDate() > day ? 1 : 0)
}
export const money = (cents: number) => (cents / 100).toLocaleString('zh-CN', {minimumFractionDigits:2, maximumFractionDigits:2})

function solve(increasing: (rate: number) => number) {
  let lo = 0, hi = 1
  if (increasing(0) >= 0) return 0
  while (increasing(hi) < 0 && hi < 1e12) hi *= 2
  for (let i = 0; i < 72; i++) {
    const mid = (lo + hi) / 2
    if (increasing(mid) > 0) hi = mid
    else lo = mid
  }
  return (lo + hi) / 2
}

export function schedule(p: CardPlan) {
  const { principal: cap, terms: n, method, value, basis } = p
  const fixed = method === 'fixed'
  if (!Number.isInteger(n) || n < 1 || n > 600 || !Number.isInteger(p.paid) || p.paid < 0 || p.paid > n ||
    !/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(p.start) ||
    ![cap,value,p.upfront].every(v => Number.isSafeInteger(v) && v >= 0) || cap > 1e11 || value > 1e13 ||
    (fixed ? value === 0 || value > 1e11 : cap < n || p.upfront >= cap) || (basis === 'rate' && value > 1e6)) return null
  const annuity = (r: number) => r ? cap * r / -Math.expm1(-n * Math.log1p(r)) : cap / n
  const total = basis === 'payment' ? value * n : basis === 'fee' ? cap + value * n : value
  if (basis !== 'rate' && (total < cap || total > 1e13)) return null
  const factor = method === 'equal' ? (n + 1) / 2 : n
  const rate = fixed ? 0 : basis === 'rate' ? value / 1e6 / 12 : method === 'annuity'
    ? solve(r => annuity(r) * n - total) : (total - cap) / cap / factor
  if (rate > 1) return null
  const installment = annuity(rate)
  const portion = (amount:number,i:number) => Math.round(amount*(i+1)/n)-Math.round(amount*i/n)
  let balance = cap, sum = 0
  const rows = Array.from({length:n}, (_,i) => {
    const last = i === n - 1
    // Round cumulative principal so the last installment clears the balance to the cent.
    const annuityPrincipal = rate===0 ? portion(cap,i) :
      Math.round(cap*Math.expm1((i+1)*Math.log1p(rate))/Math.expm1(n*Math.log1p(rate))) - (cap-balance)
    const principal = last ? balance : method==='interest' ? 0 :
      method==='annuity' ? annuityPrincipal : portion(cap,i)
    const interest = Math.round((method==='flat'?cap:balance)*rate)
    const target = basis==='rate' ? Math.round(installment*n) : total
    const regular = Math.round(installment)
    // Avoid negative final interest when cumulative cent rounding exceeds the final charge.
    const usePortions = regular*(n-1) >= target || target-regular*(n-1) < Math.round(installment/(1+rate))
    const amount = fixed ? value : !rate ? principal : method==='annuity' ?
      (usePortions ? portion(target,i) : last ? target-sum : regular) :
      basis==='payment' ? value : basis==='total' && method==='flat' ? principal+portion(total-cap,i) :
      last && basis==='total' ? total-sum : principal+interest
    balance -= principal
    sum += amount
    return {month:shift(p.start,i), index:i+1, amount, principal, interest:fixed ? 0 : amount-principal, balance}
  })
  if (rows.some(r=>r.interest < 0 || r.principal < 0 || r.amount <= 0)) return null
  const irr = fixed ? null : solve(r => cap - p.upfront - rows.reduceRight((pv,row)=>(pv+row.amount)/(1+r),0))
  const effective = irr === null ? null : Math.expm1(12 * Math.log1p(irr))*100
  return {rows, sum, rate:rate*1200, effective}
}

export function cycleStart(key: string, day?: number | null) {
  const previous = dueDate(shift(key,-1),day)
  return previous ? new Date(previous.getFullYear(),previous.getMonth(),previous.getDate()+1)
    : new Date(+key.slice(0,4),+key.slice(5)-1,1)
}

export function project(settings: CardSettings, now: Date, day?: number | null, history?: TransferHistory) {
  const month = nextMonth(now,day)
  const mixed = settings.mode==='mixed'
  const cycles = new Map<string,ReturnType<typeof cycle>>()
  function cycle(key: string) {
    const records = history?.byMonth.get(key) ?? []
    const transfers = records.reduce((n,tx)=>n+Math.round(tx.amount*100),0)
    const start = cycleStart(key,day)
    const incomplete = !!history && (!Number.isFinite(history.cutoff) || history.uncertain.has(key) ||
      history.cutoff > start.getTime())
    const bill = mixed ? history?.bill?.(key) : undefined
    const ordinary = mixed ? bill?.amount : settings.mode==='loan' ? 0 : settings.month===key ? settings.ordinary : null
    const correction = settings.corrections?.[key]
    const unknown = ordinary == null || !Number.isSafeInteger(ordinary) || (incomplete && correction == null)
    return {start,records,transfers,correction,unknown,incomplete,bill,ordinary:ordinary??0,
      credit: correction ?? (incomplete ? 0 : transfers), total:ordinary??0, baseline:0, rows:[] as PaymentRow[]}
  }
  cycles.set(month,cycle(month))
  const schedules = settings.plans.map(schedule)
  const invalid = schedules.some(s=>!s)
  // Reserve manually settled installments before consuming a single account-wide pool.
  const entries = settings.plans.map((p,i)=>(schedules[i]?.rows??[]).map(row=>{
    const c = cycles.get(row.month) ?? cycle(row.month)
    cycles.set(row.month,c)
    c.total += row.amount
    const manual = row.index <= p.paid
    if (manual) c.baseline += row.amount
    const entry = {...row,manual,name:p.name,paid:manual?row.amount:0,unknown:false,
      parts:[] as PaymentPart[],inferred:false,corrected:false,partialBill:false,unbilled:false,byBill:mixed}
    c.rows.push(entry)
    return entry
  }))
  // A late debit may identify the preceding installment by its exact amount.
  // Keep ambiguous payments in their original interval and never mutate shared history.
  if (settings.mode==='loan' && day) {
    for (const key of [...cycles.keys()].sort()) {
      const previous = cycles.get(key)!
      const nextKey=shift(key,1)
      const next=cycles.get(nextKey) ?? (history?.byMonth.has(nextKey) ? cycle(nextKey) : undefined)
      if (!next || key>=month || previous.unknown || next.unknown ||
          previous.correction!=null || next.correction!=null ||
          !previous.total || previous.records.length || previous.rows.length!==1 || previous.baseline ||
          next.rows.length>1 || next.baseline || next.total===previous.total) continue
      const matches = next.records.filter(tx=>monthKey(new Date(tx.happened_at))===key &&
        Math.round(tx.amount*100)===previous.total)
      if (matches.length!==1) continue
      previous.records=matches
      previous.credit=previous.transfers=previous.total
      next.records=next.records.filter(tx=>tx!==matches[0])
      next.credit=next.transfers=next.transfers-previous.total
    }
  }
  for (const [key,c] of cycles) {
    if (!mixed) {
      allocate(c,key<=month)
      continue
    }
    // One bill, one payment pool. Never attribute partial payments to a specific plan.
    c.total=Math.max(0,c.total)
    const paid=Math.max(c.baseline,c.credit)
    for (const row of c.rows) {
      if (row.manual || key>month) continue
      row.unbilled=c.bill?.reason==='未出账'
      row.unknown=c.unknown && !row.unbilled
      if (c.unknown) continue
      if (paid>=c.total) {
        row.paid=row.amount
        row.corrected=c.correction!=null
      } else row.partialBill=paid>0
    }
  }
  const progress = entries.map((rows,i)=>({
    rows, paid:rows.filter(r=>r.paid===r.amount).length, plan:settings.plans[i],
    uncertain:rows.filter(r=>r.unknown).length,
  }))
  const active = progress.filter(v=>v.paid<v.plan.terms).map(v=>({...v.plan,paid:v.paid}))
  const pending = entries.flat().filter(r=>r.paid<r.amount).map(r=>({...r,amount:r.amount-r.paid}))
  // Keep upcoming reminders independent of the calendar month displayed on a loan.
  const displayMonth = settings.mode==='loan' ? monthKey(now) : month
  const displayCycle = cycles.get(displayMonth)
  const current = cycles.get(month)!
  const amount = pending.reduce((sum,r)=>sum+(r.month===month?r.amount:0),0)
  const paid = Math.min(current.total,Math.max(current.credit,current.baseline))
  const due = invalid || current.unknown ? null : (current.total-paid)/100
  // nextMonth keeps the due date itself in the current repayment period.
  const pastDueMonths = new Set(settings.mode==='loan' && day
    ? pending.filter(row=>row.month<month).map(row=>row.month) : [])
  const calendarMonth = displayMonth===month ? null : {
    month:displayMonth, date:dueDate(displayMonth,day),
    current:displayCycle ?? cycle(displayMonth),
    paid:displayCycle?.rows.reduce((sum,row)=>sum+row.paid,0) ?? 0,
    due:invalid || displayCycle?.unknown ? null :
      (displayCycle?.rows.reduce((sum,row)=>sum+row.amount-row.paid,0) ?? 0)/100,
  }
  return {calendarMonth,pastDueMonths,loanCycles:settings.mode==="loan"?cycles:null,active,pending,progress,month,amount,mixed,bills:mixed?cycles:null,date:dueDate(month,day),current,paid,due}
}
