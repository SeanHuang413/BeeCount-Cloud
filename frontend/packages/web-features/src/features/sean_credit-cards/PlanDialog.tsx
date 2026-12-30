import { RecordIcon } from '../sean_shared/RecordIcon'
import { useMemo, useState } from 'react'
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@beecount/ui'
import type { CardPlan, CardSettings } from '@beecount/api-client'
import { transferHistory } from './transfers'
import type { AnalyzedCard } from './analysis'
import { methods, money, nextMonth, project, schedule } from './plans'

const control = 'block mt-1 h-10 w-full min-w-0 rounded-lg border bg-background px-2 text-base text-foreground'
const modes = {loan:'贷款 / 纯分期', mixed:'信用卡分期（随账单还款）', manual:'手动指定本期应还', normal:'普通信用卡'}
const basisLabels = {rate:'年利率 (%)', payment:'每月还款', total:'还款总额', fee:'每期手续费'}
const empty = (start:string): CardPlan => ({name:'', start, terms:12, paid:0, method:'annuity', basis:'rate', principal:0, value:0, upfront:0, low:null, high:null})

function NumberField({label,value,scale=100,onChange,optional=false}:{
  label:string; value:number|null; scale?:number; onChange:(v:number|null)=>void; optional?:boolean
}) {
  const [raw,setRaw] = useState(value === null || !Number.isFinite(value) ? '' : String(Number((value/scale).toFixed(4))))
  const digits = Math.log10(scale)
  return <label className="min-w-0">{label}<input className={control} inputMode={digits?'decimal':'numeric'}
    aria-invalid={Number.isNaN(value)} value={raw} onChange={e=>{
      const v=e.target.value
      setRaw(v)
      const valid=/^\d+(\.\d*)?$/.test(v) && (v.split('.')[1]?.length ?? 0)<=digits
      onChange(!v && optional ? null : valid ? Math.round(Number(v)*scale) : NaN)
    }}/></label>
}

type Progress = ReturnType<typeof project>['progress'][number]
function Preview({plan, progress, expanded=false, bills}:{
  plan:CardPlan; progress?:Progress; expanded?:boolean; bills?:ReturnType<typeof project>['bills']
}) {
  const [limit,setLimit]=useState(12)
  const result=schedule(plan)
  if (!result) return <p role="alert" className="text-sm text-destructive">请核对本金、期数、金额及利率。金额最多两位小数，年利率最多四位。</p>
  const {rows, effective, sum, rate}=result
  const fixed=plan.method==='fixed'
  const settled = (i:number) => {
    const row=progress?.rows[i]
    return row ? row.paid===row.amount : i<plan.paid
  }
  const left=rows.filter((_,i)=>!settled(i))
  const balance=left.reduce((n,r)=>n+r.principal,0)
  const estimate=left.reduce((n,r)=>n+r.interest,0)
  const rating=effective===null || plan.low===null || plan.high===null ? ''
    : effective<plan.low?'偏低':effective>plan.high?'偏高':'区间内'
  return <div className="space-y-1 text-sm">
    <div className="flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
      <span>{rows.length-left.length}/{rows.length} 期已还 · {rows[rows.length-1].month} 到期</span>
      {!fixed && <span>{progress?.uncertain ? progress.uncertain+" 期待核对" : "未结期本金 "+money(balance)}</span>}
    </div>
    <div className="h-1 overflow-hidden rounded bg-muted"><div className="h-full bg-primary" style={{width:(1-left.length/rows.length)*100+'%'}}/></div>
    {!progress && left.length>0 && <div className="flex flex-wrap justify-between gap-1 py-1">
      <span>{left[0].month} 计划还款</span><b className="text-expense">{money(left[0].amount)}</b>
    </div>}
    {!fixed && <details>
      <summary className="cursor-pointer py-1.5">综合年化 {effective?.toFixed(2)}% {rating} · 费用明细</summary>
      <dl className="grid grid-cols-2 gap-2 rounded-lg bg-muted/50 p-3 text-xs">
        {Object.entries({原始本金:plan.principal,还款合计:sum,利息及费用:sum-plan.principal+plan.upfront,...(progress?.uncertain?{}:{未结期利费:estimate})}).map(([label,n])=>
          <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="break-all font-medium">{money(n)}</dd></div>)}
        <div className="col-span-2">{plan.method==='flat'?'年费率':'名义年利率'} {rate.toFixed(3)}% · 综合年化含前置费用
          {rating && ` · 自设参考 ${plan.low}–${plan.high}%`}</div>
      </dl>
    </details>}
    <details open={expanded || undefined}>
      <summary className="cursor-pointer py-1.5 font-medium">{progress?'还款计划与记录':'每月还款计划'}</summary>
      <div className="max-h-[35dvh] overflow-y-auto overscroll-contain">
        {rows.slice(0,limit).map(r=>{
          const entry=progress?.rows[r.index-1]
          const bill=bills?.get(r.month)
          const status=entry?.manual?'手动已还':entry?.unbilled?'未出账':entry?.partialBill?'账单部分还款':
            settled(r.index-1)?(entry?.byBill?'随账单还清':'已还'):entry?.unknown?'待核对':entry?.paid?'已还 '+money(entry.paid):''
          return <div className="border-t py-2" key={r.month}>
          <div className="flex flex-wrap justify-between gap-1"><span><RecordIcon kind="month" />{r.month} · 第{r.index}期 {status}</span>
            <b className="text-expense">{money(r.amount)}</b></div>
          {!fixed && <p className="text-xs text-muted-foreground">本金 {money(r.principal)} · 利息/费用 {money(r.interest)} · 余本 {money(r.balance)}</p>}
          {bill && !bill.unknown && <details className="mt-1 text-xs">
            <summary className="cursor-pointer py-1">整单 {money(bill.total)} · 已还 {money(Math.min(bill.total,Math.max(bill.credit,bill.baseline)))}</summary>
            <p>普通净额 {money(bill.ordinary)} · 本期分期 {money(bill.rows.reduce((n,row)=>n+row.amount,0))}</p>
            {bill.records.map(tx=><p className="mt-1 break-all" key={JSON.stringify([tx.ledger_id,tx.id])}>
              <RecordIcon kind={tx.tx_type} />{new Date(tx.happened_at).toLocaleDateString()} · {tx.from_account_name || tx.ledger_name} · {tx.tx_type==='income'?'收入抵扣':'整单转入'} <span className="text-income">{money(Math.round(tx.amount*100))}</span>
            </p>)}
          </details>}
          {entry?.corrected && <p className="text-xs text-muted-foreground">手动校正</p>}
          {!!entry?.parts.length && <details className="mt-1 text-xs">
            <summary className="cursor-pointer py-1 text-income">{entry.inferred?'推算分配':'匹配还款'} · {entry.parts.length} 笔</summary>
            {entry.parts.map(({tx,cents})=><div className="mt-1 rounded bg-muted/60 p-2" key={JSON.stringify([tx.ledger_id,tx.id])}>
              <p className="break-words"><RecordIcon kind={tx.tx_type} />{new Date(tx.happened_at).toLocaleDateString()} · {tx.from_account_name || tx.account_name || '转入'} · {tx.ledger_name}</p>
              <p>{tx.tx_type==='income'?'收入':'转入'} {money(Math.round(tx.amount*100))} · 本期抵扣 {money(cents)}</p>
              {tx.note && <p className="break-all text-muted-foreground">{tx.note}</p>}
            </div>)}
          </details>}
        </div>})}
        {limit<rows.length && <Button variant="ghost" onClick={()=>setLimit(limit+24)}>再看 24 期</Button>}
      </div>
    </details>
    {!fixed && !progress?.uncertain && left.length>0 && <details>
      <summary className="cursor-pointer py-1">提前结清试算</summary>
      <p>按{progress?.uncertain ? progress.uncertain+" 期待核对" : "未结期本金 "+money(balance)} 估算，利费全免可省 {money(estimate)}。未扣部分还款及违约金，以银行为准。</p>
    </details>}
  </div>
}

function Editor({initial,done,cancel}:{initial:CardPlan;done:(p:CardPlan)=>void;cancel:()=>void}) {
  const [p,set]=useState(initial)
  const patch=(v:Partial<CardPlan>)=>set({...p,...v})
  const fixed=p.method==='fixed'
  const valid=p.name.trim() && schedule(p) && ((p.low===null && p.high===null) ||
    (p.low!==null && p.high!==null && p.low>=0 && p.high<=1000 && p.low<p.high))
  return <>
    <div className="grid grid-cols-2 gap-3 text-xs">
      <label className="col-span-2">计划名称<input maxLength={60} className={control} value={p.name} placeholder="例如 装修贷款" onChange={e=>patch({name:e.target.value})}/></label>
      <label className="min-w-0">还款方式<select className={control} value={p.method} onChange={e=>{
        const method=e.target.value as CardPlan['method']
        patch({method, basis:method==='fixed'?'payment':'rate',value:0,...(method==='fixed'?{principal:0,upfront:0,low:null,high:null}:{})})
      }}>{Object.entries(methods).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
      <label className="min-w-0">首次还款月<input type="month" className={control} value={p.start} onChange={e=>patch({start:e.target.value})}/></label>
      <NumberField label="总期数" scale={1} value={p.terms} onChange={v=>patch({terms:v!})}/>
      <NumberField label="手动已还期数" scale={1} value={p.paid} onChange={v=>patch({paid:v!})}/>
      {!fixed && <NumberField label="原始本金" value={p.principal} onChange={v=>patch({principal:v!})}/>}
      {!fixed && <NumberField label="前置费用" value={p.upfront} onChange={v=>patch({upfront:v!})}/>}
      {!fixed && p.method!=='free' && <label className="min-w-0">计算依据<select className={control} value={p.basis}
        onChange={e=>patch({basis:e.target.value as CardPlan['basis'],value:0})}>
        <option value="rate">{p.method==='flat'?'年费率':'年利率'}</option>
        {['annuity','flat'].includes(p.method) && <option value="payment">月供反推</option>}
        <option value="total">总额反推</option>
        {p.method==='flat' && <option value="fee">每期手续费</option>}
      </select></label>}
      {p.method!=='free' && <NumberField key={p.method+p.basis} label={p.basis==='rate' && p.method==='flat'?'年费率 (%)':basisLabels[p.basis]}
        scale={p.basis==='rate'?10000:100} value={p.value} onChange={v=>patch({value:v!})}/>}
      {!fixed && <details className="col-span-2"><summary className="cursor-pointer">年化参考区间（选填）</summary>
        <div className="grid grid-cols-2 gap-2 mt-2">{(['low','high'] as const).map(k=><NumberField key={k} label={k==='low'?'下限 %':'上限 %'} optional
          value={p[k]===null?null:p[k]!*100} onChange={v=>patch({[k]:v===null?null:v/100})}/>)}</div>
      </details>}
    </div>
    <Preview plan={p}/>
    <div className="flex justify-end gap-2"><Button variant="outline" onClick={cancel}>取消</Button>
      <Button disabled={!valid} onClick={()=>done({...p,name:p.name.trim()})}>应用计划</Button></div>
  </>
}

export function PlanDialog({card,now,save,close,initialFocus=null}:{initialFocus?:number|null;card:AnalyzedCard;now:Date;save:(s:CardSettings,saved:()=>void)=>Promise<void>;close:()=>void}) {
  const [selected,select]=useState(initialFocus)
  const a=card.account
  const upcoming=nextMonth(now,a.payment_due_day)
  const old=card.settings
  const [form,set]=useState<CardSettings>({account:a.id,currency:card.currency,revision:'',plans:[],mode:'loan',...old,
    month:upcoming,ordinary:old?.month===upcoming?old.ordinary:null})
  const [editing,edit]=useState<number|null>(null)
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const [saved,setSaved]=useState(false)
  const [dirty,mark]=useState(false)
  const change=(patch:Partial<CardSettings>)=>{set({...form,...patch});mark(true);fail('')}
  const cancel=()=>{if(!busy && (!(dirty || editing!==null) || window.confirm('放弃未保存的修改？'))) close()}
  const manual=form.mode==='manual'
  const mixed=form.mode==='mixed'
  const day=card.officialDay || form.due_day || undefined
  const changedDay=day!==(a.payment_due_day || undefined)
  const history=useMemo(()=> (!changedDay && card.history) || transferHistory([],a.id,card.currency,day,now,NaN),[card,now,a,changedDay,day])
  const projection=useMemo(()=>project(form,now,day,history),[form,now,day,history])
  const {current,paid,due,month}=projection.calendarMonth ?? projection
  const corrected=form.corrections?.[month]
  const correct=(value:number|null)=>{
    const corrections={...form.corrections}
    if(value===null) delete corrections[month]
    else corrections[month]=value
    change({corrections})
  }
  const valid=(corrected===undefined || (Number.isSafeInteger(corrected) && corrected>=0 && corrected<=1e11)) && (manual || form.plans.length>0) && (!manual||(Number.isSafeInteger(form.ordinary) && form.ordinary!>=0 && form.ordinary!<=1e11))
  async function submit(reset=false) {
    if(reset && !window.confirm('删除此账户的全部 Web 计划？App 数据不变。')) return
    wait(true)
    try {await save({...form,month,currency:card.currency,mode:reset?'normal':form.mode,plans:reset||manual?[]:form.plans,ordinary:reset||!manual?null:form.ordinary},()=>setSaved(true)); close()}
    catch {fail('保存失败，请检查输入。若其他设备已修改，请关闭后刷新。');wait(false)}
  }
  return <Dialog open onOpenChange={v=>{if(!v) cancel()}}>
    <DialogContent className="flex max-h-[90dvh] w-[95vw] max-w-xl flex-col gap-3 overflow-hidden p-4">
      {busy && <div role="status" className="absolute inset-0 z-50 flex items-center justify-center gap-2 rounded-lg bg-background/95 text-sm font-medium">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent"/>
        {saved?'已保存，正在核对还款流水…':'正在保存设置…'}
      </div>}
      <DialogTitle className="pr-7 truncate"><RecordIcon kind="credit" account={a} />{a.name} · {editing!==null?'编辑计划':selected!==null?'分期详情':'还款设置'}</DialogTitle>
      <DialogDescription>{card.currency || '账户原币'} · {day?'每月 '+day+' 日还款':'未设置还款日'} · {month}</DialogDescription>
      <div ref={el=>el?.toggleAttribute('inert',busy)} key={editing!==null?'edit':selected??'list'} className="min-h-0 space-y-3 overflow-y-auto overscroll-contain text-sm tabular-nums">
        {editing!==null ? <Editor initial={form.plans[editing]??empty(month)} cancel={()=>edit(null)} done={p=>{
          const plans=[...form.plans];plans[editing]=p;change({plans});edit(null)
        }}/> : <>
          {form.currency!==card.currency && <p role="alert">原计划币种已变化，请清除还款设置后重新配置。</p>}
          {selected!==null ? <button className="py-1 text-xs text-muted-foreground" onClick={()=>select(null)}>‹ 全部计划与设置</button> : <>
          {!card.officialDay && <label>Web 还款日（官方账户未设置时使用）
            <select className={control} value={form.due_day ?? ''} onChange={e=>change({due_day:Number(e.target.value)||null})}>
              <option value="">未设置</option>
              {Array.from({length:31},(_,i)=><option key={i} value={i+1}>{i+1} 日</option>)}
            </select>
          </label>}
          {changedDay && <p>保存后将按新还款日重新核对流水。</p>}
          <label>还款模式<select className={control} value={form.mode} onChange={e=>change({mode:e.target.value as CardSettings['mode'],ordinary:null})}>
            <option value="loan">{modes.loan}</option>{(a.account_type!=='loan'||mixed) && <option value="mixed">{modes.mixed}</option>}
            <option value="manual" disabled={!!form.plans.length}>{modes.manual}</option>
          </select></label>
          {mixed && <p className="text-xs text-muted-foreground">App 只记普通消费与整笔还款。账单还清后，本期分期一并结清。</p>}
          {manual && <NumberField key={form.mode} label={month+' 应还总额'}
            value={form.ordinary} onChange={v=>change({ordinary:v})}/>}
          {(form.plans.length>0 || manual) && <section className="rounded-xl bg-muted/60 p-3">
            <div className="mb-2 flex justify-between text-xs">
              <strong>{due===null?(mixed && (!current.bill || !old)?'保存后核算':current.bill?.reason || '待核对'):!current.total?'本期无应还':!due?'已还清':paid?'部分还款':'待还款'}</strong>
              <span className="text-muted-foreground">{corrected!=null?'手动校正':current.baseline?'含手动期数':'自动抵扣'}</span>
            </div>
            <div className="grid grid-cols-3 gap-1 text-xs">
              {(['本期应还','已还','剩余'] as const).map((label,i)=><div key={label}>
                <p className="text-muted-foreground">{label}</p>
                <b className={'block break-all text-sm sm:text-base '+['','text-income','text-expense'][i]}>
                  {due===null?'—':money([current.total,paid,current.total-paid][i])}
                </b>
              </div>)}
            </div>
            {mixed && current.bill?.amount!=null && <p className="mt-2 text-xs text-muted-foreground">
              普通净额 {money(current.ordinary)} · 分期 {money(current.rows.reduce((n,r)=>n+r.amount,0))}
            </p>}
            {current.incomplete && !current.bill?.reason && corrected==null && <p role="alert" className="mt-2 text-xs">{old?'还款流水不全或币种不符，请核对。':'保存后自动查询还款流水。'}</p>}
            {current.transfers>current.total && due!==null && corrected==null && <p className="mt-2 text-xs">超出 {money(current.transfers-current.total)}，不结转。</p>}
          </section>}
          </>}
          {!manual && form.plans.map((p,i)=>selected!==null && selected!==i ? null : <div className="space-y-2 rounded-xl border p-3" key={i}>
            <div className="flex flex-wrap items-center gap-2"><strong className="mr-auto break-all"><RecordIcon kind="plan" />{p.name}</strong>
              <button className="p-2" onClick={()=>edit(i)}>编辑</button>
              <button className="p-2 text-destructive" onClick={()=>{if(window.confirm('移除此计划？保存后生效。')) {select(null);change({plans:form.plans.filter((_,j)=>i!==j)})}}}>移除</button>
            </div>
            <p className="text-xs text-muted-foreground">{methods[p.method]} · {p.start} 起</p>
            <Preview plan={p} progress={projection.progress[i]} bills={projection.bills} expanded={selected===i}/>
          </div>)}
          {selected===null && <>
          {!manual && <Button disabled={form.plans.length>=30} variant="outline" className="w-full" onClick={()=>edit(form.plans.length)}>＋ 新增贷款或分期</Button>}
          <details className="text-xs">
            <summary className="cursor-pointer py-2 text-sm">本期还款 · {current.records.length} 笔　{money(current.transfers)}</summary>
            <p className="text-muted-foreground">{current.start.toLocaleDateString()} 至今 · {mixed?'按整单抵扣，不逐笔分配。':'优先匹配同额计划，超额不结转。'}</p>
            {current.records.map(r=><div className="flex justify-between gap-2 py-2" key={r.ledger_id+':'+r.id}>
              <span className="break-all">{new Date(r.happened_at).toLocaleDateString()} · {r.tx_type==='income'?'收入抵扣':r.from_account_name || r.ledger_name}</span>
              <span className="shrink-0 text-income">{money(Math.round(r.amount*100))}</span></div>)}
          </details>
          <details>
            <summary className="cursor-pointer py-2">手动校正{corrected!=null?' · 已启用':''}</summary>
            <NumberField label="本期还款总额（留空自动统计）" optional value={corrected??null} onChange={correct}/>
            <p className="mt-1 text-xs text-muted-foreground">替代本期还款。编辑计划可补录从首期起已还的期数，重叠不累加。</p>
          </details>
          </>}
        </>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {editing===null && (dirty || selected===null) && <div className="flex items-center justify-between gap-2 border-t pt-3">
        {old && selected===null && <button className="text-xs text-destructive" disabled={busy} onClick={()=>submit(true)}>清除还款设置</button>}
        <Button className="ml-auto" disabled={busy||!valid||!dirty||form.currency!==card.currency} onClick={()=>submit()}>{busy?'保存中…':'保存设置'}</Button>
      </div>}
    </DialogContent>
  </Dialog>
}
