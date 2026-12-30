import { createContext, useContext, useEffect, useState, useMemo, type ReactNode } from 'react'
import { ChartPie, Wallet } from 'lucide-react'
import type { WorkspaceCategory } from '@beecount/api-client'
import { CategoryIcon } from '../../components/CategoryIcon'

type Icons = { fontReady: boolean; byId: Map<string,WorkspaceCategory>; previews: Record<string,string> }
const Context = createContext<Icons | null>(null)

export function BudgetIcons({categories, previews, children}: {
  categories: WorkspaceCategory[]; previews: Record<string,string>; children: ReactNode
}) {
  const [fontReady, setFontReady] = useState(false)
  useEffect(() => {
    if (!document.fonts?.load) return
    let active = true
    document.fonts.load('18px "Material Symbols Outlined"').then(faces => {
      if (active) setFontReady(faces.length > 0)
    }).catch(() => { /* Keep the local icon when the font is unavailable. */ })
    return () => { active = false }
  }, [])
  const value = useMemo(() => ({
    byId: new Map(categories.map(c => [c.id, c])), previews, fontReady,
  }), [categories, previews, fontReady])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function BudgetIcon({id,total}: {id?:string|null; total?:boolean}) {
  const icons = useContext(Context)
  if (!icons || (!id && !total)) return null
  const c = id ? icons.byId.get(id) : undefined
  const image = c?.icon_type === 'custom' && (icons.previews[c.icon_cloud_file_id ?? ''] ||
    /^(https?:|data:image|blob:|\/)/.test(c.icon ?? ''))
  return <span aria-hidden="true" className="mr-1.5 inline-flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted align-middle text-foreground">
    {total ? <Wallet className="size-4"/> : !image && !icons.fontReady ? <ChartPie className="size-4" /> : <CategoryIcon icon={c?.icon} iconType={c?.icon_type}
      iconCloudFileId={c?.icon_cloud_file_id} iconPreviewUrlByFileId={icons.previews} size={18}/>}
  </span>
}
