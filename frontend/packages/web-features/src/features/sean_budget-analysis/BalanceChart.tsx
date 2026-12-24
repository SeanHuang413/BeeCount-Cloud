import { BudgetIcon } from './BudgetIcons'
import { CartesianGrid, LineChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '@beecount/ui'
import type { analyze, Line as Row } from './analysis'

type Result = ReturnType<typeof analyze>
const palette = ['#0d9488','#6366f1','#ea580c','#db2777','#0284c7','#65a30d','#9333ea','#ca8a04','#dc2626','#0891b2']
const color = (i: number) => palette[i] || `hsl(${(i*137.508)%360} 65% 48%)`

export function chartRows(result: Result, used: (r:Row)=>number) {
  return result.periods.map(period=>{
    const byId = new Map(period.lines.map(row=>[row.id,row]))
    const point: Record<string,string|number|null> = {month:period.month.slice(2).replace('-','/')}
    result.lines.forEach(({id},i)=>{
      const item = byId.get(id)
      point['spent'+i] = item ? used(item)/100 : null
      point['balance'+i] = item ? (item.limit-used(item))/100 : null
    })
    return point
  })
}

export function BalanceChart({result, used, money}: {result: Result; used: (r:Row)=>number; money:(v:number)=>string}) {
  if (!result.lines.length) return null
  const data = chartRows(result,used)
  return <Card className="min-w-0 space-y-4 p-4">
    <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
      {result.lines.map((row,i)=><span key={row.id} className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full" style={{backgroundColor:color(i)}}/><BudgetIcon id={row.id}/>{row.name}
      </span>)}
    </div>
    {(['spent','balance'] as const).map(metric=><section key={metric}>
      <h2 className="mb-2 font-semibold">{metric==='spent'?'各分类月度支出':'各分类月度结余'}</h2>
      <div className="h-56 min-w-0 md:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{top:8,right:16,bottom:4,left:0}}>
            <CartesianGrid vertical={false} strokeDasharray="3 4" strokeOpacity={0.3}/>
            <XAxis dataKey="month" tick={{fontSize:11}} tickLine={false}/>
            <YAxis width={62} tick={{fontSize:11}} axisLine={false} tickLine={false}/>
            <ReferenceLine y={0} stroke="currentColor" strokeOpacity={.4}/>
            <Tooltip contentStyle={{background:'hsl(var(--card))',borderRadius:10,fontSize:12}}
              formatter={v=>money(Number(v)*100)} />
            {result.lines.map((row,i)=><Line key={row.id} name={row.name} dataKey={metric+i}
              stroke={color(i)} strokeWidth={2} dot={{r:2}} activeDot={{r:4}} isAnimationActive={false}/>)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>)}
  </Card>
}
