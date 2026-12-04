export function financeMoney(value: number, currency: string) {
  try { return new Intl.NumberFormat('zh-CN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value) }
  catch { return `${currency || '未设置币种'} ${value.toFixed(2)}` }
}
export const monthKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
