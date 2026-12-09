export const kindNames: Record<string, string> = { stock: '股票', etf: 'ETF', fund: '基金', bond: '债券', other: '其他' }
const builtin = (kind: string) => Object.prototype.hasOwnProperty.call(kindNames, kind)
export const kindName = (kind: string) => builtin(kind) ? kindNames[kind] : kind

export function kindOptions(positions: { kind: string }[]) {
  const custom = [...new Set(positions.map(row => row.kind).filter(kind => !builtin(kind)))].sort((a, b) => a.localeCompare(b, 'zh-CN'))
  return [...Object.entries(kindNames), ...custom.map(kind => [kind, kind])]
}
