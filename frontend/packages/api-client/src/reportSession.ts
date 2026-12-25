type ReportSession = {
  read<T>(token: string, path: string, load: () => Promise<T>): Promise<T>
  clear: (path?: string) => void
}

let session: ReportSession | undefined
const subscribers = new Set<() => void>()

export function installReportSession(next: ReportSession) {
  session = next
  return () => {
    if (session === next) session = undefined
    next.clear()
  }
}

export function clearReportReads(path?: string) {
  session?.clear(path)
}

export function notifyReportSync() {
  clearReportReads()
  for (const refresh of [...subscribers]) refresh()
}

export function subscribeReportSync(refresh: () => void) {
  subscribers.add(refresh)
  return () => { subscribers.delete(refresh) }
}

export function reportGet<T>(path: string, token: string, load: () => Promise<T>) {
  // Never retain auth, admin, download, attachment or export responses.
  if (!session || path.startsWith('/sean-finance/record-transfer/') ||
      !/^\/(?:read\/|sean-finance\/|sean-investments(?:[/?]|$)|ledgers\/[^/]+\/(?:shared-resources|recurring-rules)$)/.test(path)) {
    return load()
  }
  return session.read(token,path,load)
}
