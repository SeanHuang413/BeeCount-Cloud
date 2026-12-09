const palette = [
  'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
  'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300',
  'bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-300',
  'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
  'bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300',
]

export function SeanLabelBadge({ name }: { name?: string | null }) {
  let hash = 0
  for (const char of name || '') hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0
  const color = name ? palette[hash % palette.length] : 'bg-muted text-muted-foreground'
  return <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${color}`}>
    <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
    <span className="min-w-0 break-all">{name || '未分类'}</span>
  </span>
}
