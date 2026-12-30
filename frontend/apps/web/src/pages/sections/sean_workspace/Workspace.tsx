import { createContext, useContext, useLayoutEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { fetchWorkspaceAccounts, fetchWorkspaceCategories, fetchWorkspaceTags, subscribeWorkspaceWrites } from '@beecount/api-client'
import { useAuth } from '../../../context/AuthContext'
import { useSyncEvent } from '../../../context/SyncSocketContext'
import { createWorkspaceStore } from './store'

const Context = createContext<ReturnType<typeof createWorkspaceStore> | null>(null)

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { token, sessionUserId } = useAuth()
  const store = useMemo(createWorkspaceStore, [token, sessionUserId])
  useSyncEvent('any', event => {
    if (event.type === 'member_change' || event.type === 'backup_restore') store.invalidate(true)
    else if (event.type === 'sync_change' || event.type === 'sync_change_batch' ||
             event.type === 'shared_resource_change') store.invalidate()
  })
  useLayoutEffect(() => {
    const unsubscribe = subscribeWorkspaceWrites(() => store.invalidate())
    const resume = () => { if (!document.hidden) store.invalidate() }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    window.addEventListener('pageshow', resume)
    return () => {
      unsubscribe()
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
      window.removeEventListener('pageshow', resume)
      store.stop()
    }
  }, [store])
  return <Context.Provider value={store}>{children}</Context.Provider>
}

function useEntry<T>(key: string, load: () => Promise<T>, delay?: number) {
  const store = useContext(Context)
  if (!store) throw new Error('Missing WorkspaceProvider')
  // The key includes every argument except the session, owned by the provider.
  return useMemo(() => store.entry(key, load, delay), [store, key, delay])
}

export function useWorkspaceRead<T>(key: string, load: () => Promise<T>, delay?: number) {
  const entry = useEntry(key, load, delay)
  const snapshot = useSyncExternalStore(entry.subscribe, entry.get, entry.get)
  return { ...snapshot, refresh: entry.refresh }
}

const readers = { accounts: fetchWorkspaceAccounts, categories: fetchWorkspaceCategories, tags: fetchWorkspaceTags }
type Resource = keyof typeof readers
type Rows<K extends Resource> = Awaited<ReturnType<typeof readers[K]>>

// These three endpoints sort before slicing. One 2000-row response covers
// both the editor and the original 500-row lists, never a different user.
export function useDictionary<K extends Resource>(kind: K, userId?: string) {
  const { token } = useAuth()
  return useWorkspaceRead(JSON.stringify([kind, userId]), () =>
    readers[kind](token, { userId, limit: 2000 }) as Promise<Rows<K>>)
}

export function useCategoryPrefetch() {
  const { token } = useAuth()
  const store = useContext(Context)
  return useMemo(() => async () => {
    const entry = store!.entry(JSON.stringify(['categories', undefined]), () =>
      fetchWorkspaceCategories(token, { limit: 2000 }))
    await entry.refresh()
    return entry.get().data ?? []
  }, [store, token])
}
