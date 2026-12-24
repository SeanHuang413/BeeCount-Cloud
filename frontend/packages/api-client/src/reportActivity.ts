type Observer = () => () => void
const observers = new Set<Observer>()

// Capture only requests that start while a report is mounted. Never expose URLs or tokens.
export function observeReportReads(observer: Observer) {
  observers.add(observer)
  return () => { observers.delete(observer) }
}

export function trackReportRead<T>(path: string, request: Promise<T>): Promise<T> {
  if (!observers.size || !/^\/(read|sean-finance|sean-investments)(?:[/?]|$)/.test(path)) return request
  const finish = Array.from(observers, start => start())
  return request.finally(() => finish.forEach(done => done()))
}
