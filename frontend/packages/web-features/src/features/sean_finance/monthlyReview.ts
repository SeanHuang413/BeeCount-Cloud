import type { WorkspaceTransaction } from '@beecount/api-client'
import { localReportDay } from '../sean_shared/reportData'

export function analyzeMonthlyReview(transactions: WorkspaceTransaction[], month: string) {
  const [year, number] = month.split('-').map(Number)
  const previous = new Date(year, number - 2, 1)
  const previousKey = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`
  let income = 0, expense = 0, previousExpense = 0
  const currentCategories = new Map<string, { name: string; amount: number; previous: number }>()
  const previousCategories = new Map<string, number>()
  const current: WorkspaceTransaction[] = []
  for (const tx of transactions) {
    if (tx.exclude_from_stats || !['income', 'expense'].includes(tx.tx_type)) continue
    const amount = Number(tx.native_amount ?? tx.amount)
    if (!Number.isFinite(amount) || amount <= 0) continue
    const key = localReportDay(tx.happened_at).slice(0, 7)
    const category = tx.category_id || tx.category_name || '未分类'
    if (key === previousKey && tx.tx_type === 'expense') {
      previousExpense += amount; previousCategories.set(category, (previousCategories.get(category) || 0) + amount)
    }
    if (key !== month) continue
    current.push(tx)
    if (tx.tx_type === 'income') income += amount
    else { expense += amount; const row = currentCategories.get(category) || { name: tx.category_name || '未分类', amount: 0, previous: 0 }; row.amount += amount; currentCategories.set(category, row) }
  }
  const categories = [...currentCategories].map(([id, row]) => ({ id, ...row, previous: previousCategories.get(id) || 0,
    change: row.amount - (previousCategories.get(id) || 0) })).sort((a, b) => b.change - a.change)
  return { month, previousKey, income, expense, balance: income - expense, previousExpense, expenseChange: expense - previousExpense, current, categories }
}
