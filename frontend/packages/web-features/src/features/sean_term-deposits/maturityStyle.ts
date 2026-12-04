import type { SeanTermDeposit } from '@beecount/api-client'
import { termPriority } from './labels'

export function maturityStyle(row: SeanTermDeposit) {
  const priority = termPriority(row)
  if (priority === 0) return {
    card: 'border-red-300 bg-red-50/60 dark:border-red-800 dark:bg-red-950/20',
    badge: 'inline-block rounded-full bg-red-100 px-2 py-1 text-xs font-medium text-red-700 dark:bg-red-950 dark:text-red-300',
  }
  if (priority === 1) return {
    card: 'border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/20',
    badge: 'inline-block rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  }
  return { card: '', badge: 'text-xs text-muted-foreground' }
}
