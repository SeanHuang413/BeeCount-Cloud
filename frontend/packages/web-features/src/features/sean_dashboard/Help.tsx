import { useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@beecount/ui'

export function DashboardHelp({ title, text }: { title: string; text: string }) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" aria-label={title.endsWith('说明') ? title : title + '说明'} aria-haspopup="dialog" onClick={() => setOpen(true)}
      className="inline-flex h-11 w-11 shrink-0 md:h-7 md:w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
      <CircleHelp className="h-5 w-5 md:h-4 md:w-4" />
    </button>
    {open && <Dialog open onOpenChange={setOpen}><DialogContent className="sm:max-w-sm">
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{text}</DialogDescription>
    </DialogContent></Dialog>}
  </>
}
