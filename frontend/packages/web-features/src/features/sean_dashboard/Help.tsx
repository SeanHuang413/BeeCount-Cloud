import { useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@beecount/ui'

export function DashboardHelp({ title, text }: { title: string; text: string }) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" aria-label={title + '说明'} aria-haspopup="dialog" onClick={() => setOpen(true)}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
      <CircleHelp className="h-4 w-4" />
    </button>
    {open && <Dialog open onOpenChange={setOpen}><DialogContent className="sm:max-w-sm">
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{text}</DialogDescription>
    </DialogContent></Dialog>}
  </>
}
