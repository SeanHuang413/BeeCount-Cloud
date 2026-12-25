import { useState } from 'react'
import type { SortMode } from './accountSort'

const labels = { smart: '智能排序', activity: '活跃度', recent: '最近使用', balance: '当前余额', debt: '当前欠款', due: '本期应还', date: '还款日期' }
const modes: Record<string, SortMode[]> = {
  savings_card: ['activity', 'balance', 'recent'],
  credit_card: ['smart', 'activity', 'debt', 'due', 'date'],
}

export function useAccountSort(group: 'credit_card' | 'savings_card', user?: string) {
  const key = 'sean.accountSort.' + user + '.' + group
  const options = modes[group]
  const [choice, setChoice] = useState<{ key: string; value: SortMode }>()
  let value = options[0]
  if (choice?.key === key) value = choice.value
  else if (user) {
    try {
      const stored = localStorage.getItem(key) as SortMode
      if (options.includes(stored)) value = stored
    } catch { /* Storage may be disabled. */ }
  }
  const control = <select aria-label={(group === 'credit_card' ? '信用卡' : '储蓄卡') + '排序'}
    className="h-8 shrink-0 rounded-lg border border-border bg-background px-1.5 text-xs font-medium" value={value}
    onChange={event => {
      const next = event.target.value as SortMode
      setChoice({ key, value: next })
      try { if (user) localStorage.setItem(key, next) } catch { /* Keep the in-memory selection. */ }
    }}>
    {options.map(mode => <option key={mode} value={mode}>{labels[mode]}</option>)}
  </select>
  return { value, control }
}
