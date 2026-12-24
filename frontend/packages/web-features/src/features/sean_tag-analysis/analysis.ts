import type { WorkspaceTransaction as Tx } from '@beecount/api-client'
import { localReportDay, reportAmount } from '../sean_shared/reportData'

export type Entry = {tx:Tx; tags:string[]; month:string; cents:number; category:string; account:string}
export type Criteria = {
  include:string[]; exclude:string[]; all:boolean; sources:boolean
  category:string; account:string; type:string; query:string
}
export const initial:Criteria = {include:[],exclude:[],all:false,sources:false,category:'',account:'',type:'',query:''}
export const isSource = (name:string)=>/^(AI|图片|圖片|语音|語音)\s*(记账|記帳)$/i.test(name)
export const visible = (name:string, sources:boolean)=>sources || !isSource(name)

export function tagMonths(count:number, now:Date) {
  return Array.from({length:count},(_,i)=>localReportDay(new Date(now.getFullYear(),now.getMonth()-count+i+1,1)).slice(0,7))
}

export function tagEntries(txs:Tx[], months:string[], currency:string, names:Map<string,string>, now:Date) {
  const seen = new Set<string>()
  const entries:Entry[] = []
  let unresolved = 0
  for (const tx of txs) {
    if (seen.has(tx.id) || tx.exclude_from_stats || !['income','expense'].includes(tx.tx_type)) continue
    const month = localReportDay(tx.happened_at).slice(0,7)
    const value = reportAmount(tx,currency)
    if (!months.includes(month) || new Date(tx.happened_at)>now || !value) continue
    const saved = (tx.tags_list?.length ? tx.tags_list : (tx.tags??'').split(',')).map(t=>t.trim()).filter(Boolean)
    const ids = tx.tag_ids ?? []
    const resolved = ids.map(id=>names.get(id)).filter((n):n is string=>!!n)
    const tags = [...new Set(ids.length && resolved.length===ids.length ? resolved : [...saved,...resolved])]
    if (ids.length>resolved.length && saved.length<ids.length) unresolved++
    if (!tags.length) continue
    seen.add(tx.id)
    entries.push({tx,month,tags,cents:Math.round((value+Number.EPSILON)*100),
      category:tx.category_id?'id:'+tx.category_id:'name:'+(tx.category_name||''),
      account:tx.account_id?'id:'+tx.account_id:'name:'+(tx.account_name||'')})
  }
  entries.sort((a,b)=>Date.parse(b.tx.happened_at)-Date.parse(a.tx.happened_at))
  return {entries,unresolved}
}

export function match(entries:Entry[], f:Criteria) {
  const query=f.query.trim().toLowerCase()
  return entries.filter(e=>{
    if (!e.tags.some(t=>visible(t,f.sources)) || f.exclude.some(t=>e.tags.includes(t))) return false
    if (f.include.length && !(f.all ? f.include.every(t=>e.tags.includes(t)) : f.include.some(t=>e.tags.includes(t)))) return false
    return (!f.category || e.category===f.category) && (!f.account || e.account===f.account) &&
      (!f.type || e.tx.tx_type===f.type) && (!query || e.tx.note?.toLowerCase().includes(query))
  })
}

export function totals(entries:Entry[]) {
  let income=0, expense=0
  for (const e of entries) {
    if (e.tx.tx_type==='expense') expense+=e.cents
    else income+=e.cents
  }
  return {income,expense,net:income-expense,count:entries.length}
}
export type Group = ReturnType<typeof totals> & {name:string; entries:Entry[]}
export function groups(entries:Entry[], keys:(e:Entry)=>string[]):Group[] {
  const map=new Map<string,Entry[]>()
  for (const entry of entries) for (const key of keys(entry)) {
    const items=map.get(key)
    if (items) items.push(entry)
    else map.set(key,[entry])
  }
  return Array.from(map,([name,items])=>({name,entries:items,...totals(items)}))
    .sort((a,b)=>b.expense-a.expense || b.income-a.income || b.count-a.count)
}
export function monthly(entries:Entry[],months:string[]) {
  const map=new Map(groups(entries,e=>[e.month]).map(g=>[g.name,g]))
  return months.map(name=>map.get(name)??{name,entries:[],...totals([])})
}
