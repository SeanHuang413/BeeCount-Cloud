import { expect, it } from 'vitest'
import type { ReadBudget, WorkspaceTransaction } from '@beecount/api-client'
import { analyze, monthsFor } from '../../../packages/web-features/src/features/sean_budget-analysis/analysis'

const version = (month: string, amount: number, enabled = true) =>
  ({at: month+'-15T12:00:00', amount, enabled, period:'monthly'})
const budget: ReadBudget = {id:'b', type:'category', category_id:'a', amount:1500,
  start_day:1, last_change_id:3, period:'monthly', enabled:true}
const transactions = ['11','12'].map(m => ({category_id:'a', tx_type:'expense', amount:600,
  happened_at:'2026-'+m+'-02T12:00:00'})) as WorkspaceTransaction[]
const run = (b: typeof budget, versions: ReturnType<typeof version>[], current='2026-12') =>
  analyze(monthsFor('年','2026-01',current),1,[b],[],transactions,[],{current,history:{b:versions}})

it('counts only December and excludes earlier expenses for a new budget', () => {
  const result = run(budget,[version('2026-12',1500)])
  expect(result.periods[10].lines).toEqual([])
  expect(result.summary).toMatchObject({limit:150000,spent:60000})
  expect(run(budget,[]).summary.limit).toBe(150000)
})

it('carries prior years forward and uses the final July edit for both kinds of budget', () => {
  for (const type of ['total','category']) {
    const result = run({...budget,type},[version('2025-12',1000),version('2026-07',1200),version('2026-07',1500)])
    expect(result.summary.limit).toBe(1500000)
    expect(result.periods[5].summary.limit).toBe(100000)
    expect(result.periods[6].summary.limit).toBe(150000)
  }
})

it('backfills each budget independently and keeps actual edits and empty months', () => {
  const other = {...budget,id:'c',category_id:'c',amount:300}
  const result = analyze(['2026-09','2026-10','2026-11','2026-12'],1,[budget,other],[],transactions,[],{
    current:'2026-12', startMonths:new Map([['category:a','2026-10'],['category:c','2026-11']]),
    history:{b:[version('2026-11',900),version('2026-12',1500)],c:[version('2026-12',300)]}
  })
  expect(result.periods.map(p=>p.summary.limit)).toEqual([0,90000,120000,180000])
  expect(result.periods.map(p=>p.estimated)).toEqual([false,true,true,false])
  expect(result.summary.spent).toBe(120000)
})

it('uses the selected month as an inclusive cutoff even with earlier records', () => {
  const result = analyze(['2026-11','2026-12'],1,[budget],[],transactions,[],{
    current:'2026-12', startMonths:new Map([['category:a','2026-12']]),
    history:{b:[version('2026-01',900)]}
  })
  expect(result.periods[0].summary).toMatchObject({limit:0,spent:0})
  expect(result.summary).toMatchObject({limit:150000,spent:60000})
  expect(result.periods.some(p=>p.estimated)).toBe(false)
})

it('inherits the total start dynamically until a category overrides it', () => {
  const startMonths = new Map([['total','2026-11']])
  const limits = () => analyze(['2026-10','2026-11','2026-12'],1,[budget],[],transactions,[],{
    current:'2026-12', startMonths, history:{b:[version('2026-12',1500)]}
  }).periods.map(p=>p.lines[0]?.limit ?? 0)
  expect(limits()).toEqual([0,150000,150000])
  startMonths.set('category:a','2026-12')
  startMonths.set('total','2026-10')
  expect(limits()).toEqual([0,0,150000])
  startMonths.delete('category:a')
  expect(limits()).toEqual([150000,150000,150000])
  startMonths.clear()
  expect(limits()).toEqual([0,0,150000])
})

it('includes the last month, inherits total end and respects independent category ends', () => {
  const startMonths = new Map([['total','2026-09'],['end:total','2026-10']])
  const limits = () => analyze(['2026-09','2026-10','2026-11','2026-12'],1,[budget],[],transactions,[],{
    current:'2026-11',startMonths,history:{b:[version('2026-10',1500)]}
  }).periods.map(p=>[p.summary.limit,p.summary.spent])
  expect(limits()).toEqual([[150000,0],[150000,0],[0,0],[0,0]])
  startMonths.set('end:category:a','2026-11')
  expect(limits()[2]).toEqual([150000,60000])
  expect(limits()[3]).toEqual([0,0])
  startMonths.clear()
  expect(limits()[3]).toEqual([150000,60000])
})
