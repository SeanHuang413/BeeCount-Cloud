/** Keep background image prefetch from flooding the same origin as data APIs. */
export function createRequestQueue(concurrency: number) {
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error('Invalid request concurrency')
  const pending: Array<() => void> = []
  let active = 0
  const drain = () => {
    while (active < concurrency && pending.length) {
      active++
      pending.shift()!()
    }
  }
  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        pending.push(() => {
          Promise.resolve().then(task).then(resolve, reject).finally(() => { active--; drain() })
        })
        drain()
      })
    },
  }
}
