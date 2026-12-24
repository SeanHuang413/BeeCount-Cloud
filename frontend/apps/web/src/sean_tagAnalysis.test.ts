import { expect,it } from 'vitest'
import type { WorkspaceTransaction as Tx } from '@beecount/api-client'
import { groups, initial, match, monthly, tagEntries, tagMonths, totals } from '../../../packages/web-features/src/features/sean_tag-analysis/analysis'
import { parseRoute,routePath } from './state/router'

const now=new Date(2026,1,20)
const months=tagMonths(3,now)
function tx(id:string,fields:Partial<Tx>={}):Tx {
  return {id,tx_type:'expense',amount:100,happened_at:'2025-12-01T00:01:00',tags_list:['旅行','餐饮','旅行','AI记账'],
    category_id:'food',account_id:'bank',note:'午饭',...fields} as Tx
}
const input=[tx('a'),tx('a'),tx('b',{tx_type:'income',amount:30,tags_list:[],tags:'旅行,AA',happened_at:'2026-02-01T10:00:00'}),
  tx('c',{tags_list:['图片记账']}),tx('d',{tags_list:[]}),tx('e',{tx_type:'transfer'}),
  tx('f',{exclude_from_stats:true}),tx('g',{happened_at:'2026-03-01T10:00:00'}),
  tx('h',{currency_code:'USD',native_amount:null})]
const {entries}=tagEntries(input,months,'CNY',new Map(),now)
it('registers an independent tag analysis route',()=>{
  const route={kind:'app' as const,ledgerId:'',section:'sean-tag-analysis' as const}
  expect(routePath(route)).toBe('/app/sean-tag-analysis')
  expect(parseRoute(routePath(route))).toEqual(route)
})
it('counts distinct transactions for combined totals and each tag once per transaction',()=>{
  const rows=match(entries,{...initial,include:['旅行','餐饮','AA']})
  expect(totals(rows)).toEqual({count:2,income:3000,expense:10000,net:-7000})
  const byTag=groups(rows,e=>e.tags)
  expect(byTag.find(g=>g.name==='旅行')?.count).toBe(2)
  expect(byTag.find(g=>g.name==='餐饮')?.expense).toBe(10000)
  expect(monthly(rows,months).map(r=>[r.name,r.net])).toEqual([['2025-12',-10000],['2026-01',0],['2026-02',3000]])
})
it('applies all, any, exclusion, account, category, note and source filters',()=>{
  expect(match(entries,initial)).toHaveLength(2)
  expect(match(entries,{...initial,sources:true})).toHaveLength(3)
  expect(match(entries,{...initial,include:['旅行','餐饮'],all:true,account:'id:bank',category:'id:food',query:'午',type:'expense'}).map(e=>e.tx.id)).toEqual(['a'])
  expect(match(entries,{...initial,include:['旅行'],exclude:['AA'],type:'income'})).toHaveLength(0)
  expect(match(entries,{...initial,account:'id:other'})).toHaveLength(0)
})
it('uses resolved tag names and stored native cents and reports unresolved tag IDs',()=>{
  const result=tagEntries([tx('x',{tag_ids:['1'],currency_code:'USD',native_amount:12.34}),
    tx('y',{tags_list:[],tag_ids:['2']})],months,'CNY',new Map([['1','新名称']]),now)
  expect(result.unresolved).toBe(1)
  expect(result.entries[0]).toMatchObject({tags:['新名称'],cents:1234})
})
