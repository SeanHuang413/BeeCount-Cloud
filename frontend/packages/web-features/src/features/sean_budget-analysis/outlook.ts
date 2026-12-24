import { amount, type Line } from './analysis'

// All money values are in cents. Today's remaining allowance is still available.
export function outlook(month: Line, year: Line, net: boolean, days: number, elapsed: number) {
  const used = (line: Line) => line.spent - (net ? line.offset : 0)
  const available = month.limit - used(month)
  const left = Math.max(0, days - elapsed)
  const daily = Math.floor(Math.max(0, available) / (left + 1))
  const annual = year.limit - used(year)

  // Keep isolated payments in actual spending without multiplying them over the month.
  const groups = new Map<string, { dates: Set<string>; total: number }>()
  for (const tx of month.txs) {
    const key = tx.category_id || tx.category_name
    if (!key) continue
    const group = groups.get(key) ?? {dates:new Set<string>(), total:0}
    group.dates.add(new Date(tx.happened_at).toDateString())
    group.total += amount(tx)
    groups.set(key, group)
  }
  let regular = 0
  for (const group of groups.values()) {
    if (group.dates.size >= 2) regular += group.total
  }
  // Apply confirmed reimbursements once. Do not assume future reimbursements.
  const projected = left === 0 ? available : elapsed >= 7 && regular > 0
    ? available - Math.round(regular * left / elapsed) : null
  return {daily, annual, projected}
}

type Metric = {label:string; value:number|null; warning?:boolean}
const figure = (label:string,value:number):Metric => ({label,value,warning:value<0})
function forecast(label:string, balance:number|null):Metric {
  if (balance===null) return {label,value:null}
  return {label:label.slice(0,2)+(balance<0?'预计超支':'预计结余'), value:Math.abs(balance), warning:balance<0}
}

export function periodMetrics(mode:string, periods:{month:string;summary:Line}[], summary:Line,
  year:Line, current:string, net:boolean, day:number, elapsed:number, incomplete=false, futureLimits?:number[]):Metric[] {
  const last = periods[periods.length-1]
  const active = periods.filter(p=>p.summary.limit>0)
  const used = (line:Line)=>line.spent-(net?line.offset:0)
  const spent = used(summary)
  const balance = summary.limit-spent
  const average = (value:number)=>Math.round(value/Math.max(1,active.length))
  const live = last.month===current
  if (mode==='近12个月' || (mode==='年' && !live)) {
    return [figure('月均支出',average(spent)),figure('月均结余',average(balance)),
      figure(mode==='年'?'全年结余':'累计结余',balance)]
  }
  const days = new Date(+last.month.slice(0,4), +last.month.slice(5), 0).getDate()
  if (!live) {
    return [figure('日均支出',Math.round(spent/days)),figure('实际结余',balance),
      figure('年度累计结余',year.limit-used(year))]
  }
  const month = last.summary
  const metrics = outlook(month,year,net,days,elapsed)
  if (mode==='月') {
    return [figure('每日可用',metrics.daily),
      forecast(day===1?'月底预测':'期末预测',incomplete?null:metrics.projected),
      figure('年度累计可用',metrics.annual)]
  }
  const future = futureLimits?.length ?? (12-periods.length)
  const remaining = balance+(futureLimits?.reduce((a,b)=>a+b,0) ?? future*month.limit)
  const availableMonths = future+Number(month.limit>0)
  const completed = active.filter(p=>p.month!==current)
  const typical = completed.length ? completed.reduce((sum,p)=>sum+used(p.summary),0)/completed.length : null
  // For a sparse current month use the completed-period average, never less than actual spending.
  const expected = metrics.projected!==null ? month.limit-metrics.projected
    : typical===null ? null : Math.max(used(month),typical)
  const predicted = incomplete || !month.limit || expected===null || (future>0 && typical===null) ? null
    : remaining-Math.round(expected-used(month)+future*(typical??0))
  return [availableMonths ? figure('月均可用',Math.floor(Math.max(0,remaining)/availableMonths)) : {label:'月均可用',value:null},
    forecast('年底预测',predicted),figure('全年剩余预算',remaining)]
}
