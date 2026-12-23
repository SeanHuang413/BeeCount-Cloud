import type { ReactNode } from 'react'

type DetailRow = { id: string; cells: ReactNode[] }

export function TrendDetailTable({ title, columns, rows }: {
  title: string
  columns: string[]
  rows: DetailRow[]
}) {
  if (!rows.length) return null
  return <table aria-label={title} className="block w-full text-sm tabular-nums [overflow-wrap:anywhere] sm:table sm:border sm:text-xs lg:text-sm">
    <thead className="hidden bg-muted/50 text-xs text-muted-foreground sm:table-header-group">
      <tr>{columns.map(column => <th scope="col" key={column} className="whitespace-nowrap px-1 py-3 lg:px-3 text-right font-medium first:text-left">{column}</th>)}</tr>
    </thead>
    <tbody className="grid gap-2 sm:table-row-group">
      {rows.map(row => <tr key={row.id} className="grid grid-cols-2 gap-2 rounded-lg border p-3 hover:bg-muted/20 sm:table-row sm:border-x-0">
        {row.cells.map((value, index) => <td key={columns[index]} className="first:col-span-2 first:font-medium sm:px-1 sm:py-3 lg:px-3 sm:text-right sm:first:text-left">
          {index > 0 && <div className="text-xs text-muted-foreground sm:hidden">{columns[index]}</div>}
          {value}
        </td>)}
      </tr>)}
    </tbody>
  </table>
}
