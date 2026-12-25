import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@beecount/ui'

export function useCompactControl() {
  const [open, setOpen] = useState(false)
  const id = useId()
  return { open, id, toggle: () => setOpen(value => !value) }
}

export type Control = ReturnType<typeof useCompactControl>

export function CompactButton({ control, label, active = 0 }: {
  control: Control
  label: string
  active?: number
}) {
  const { open, id, toggle } = control
  return (
    <Button size="sm" variant="outline" aria-controls={id} aria-expanded={open}
      aria-label={active ? label + "，已选" + active + "项" : label}
      className="relative h-9 gap-0.5 px-1.5 text-xs md:hidden" onClick={toggle}>
      {label}
      {active > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground">{active}</span>}
      <ChevronDown aria-hidden className={`h-4 w-4 ${open ? 'rotate-180' : ''}`} />
    </Button>
  )
}

export function CompactControls({ children, control }: { children: ReactNode; control?: Control }) {
  const actions = useCompactControl()
  const { open, id } = control ?? actions
  return <>
    {!control && <CompactButton label="操作" control={actions} />}
    <div id={id} className={`md:contents ${open ? (control ? 'block basis-full' : 'order-last flex basis-full flex-wrap items-center gap-2') : 'hidden'}`}>
      {children}
    </div>
  </>
}
