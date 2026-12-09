import { useState } from 'react'
import { Input } from '@beecount/ui'
import { kindOptions } from './kinds'

export function InvestmentKindField({ value, positions, onChange }: {
  value: string; positions: { kind: string }[]; onChange: (value: string) => void
}) {
  const [custom, setCustom] = useState(false)
  return <div className="space-y-2"><label className="block text-sm">投资类型
    <select aria-label="投资类型" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={custom ? '' : value}
      onChange={event => { const next = event.target.value; setCustom(next === ''); onChange(next) }}>
      {kindOptions(positions).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      <option value="">自定义类型…</option>
    </select>
  </label>{custom ? <label className="block text-sm">类型名称<Input aria-label="自定义投资类型名称" maxLength={16} required
    placeholder="例如：黄金、理财、可转债" value={value} onChange={event => onChange(event.target.value)} />
    <small className="text-xs text-muted-foreground">最多 16 个字符，保存品种后可复用。</small></label> : null}</div>
}
