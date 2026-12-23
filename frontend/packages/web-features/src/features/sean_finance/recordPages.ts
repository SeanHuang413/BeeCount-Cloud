export const defaultPageSize = 15

export function lastOffset(total: number, size: number) {
  return Math.max(0, Math.ceil(total / size) - 1) * size
}
