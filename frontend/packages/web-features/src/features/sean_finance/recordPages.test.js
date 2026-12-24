import { expect, it } from 'vitest'
import { defaultPageSize, lastOffset } from './recordPages'

it('defaults to fifteen rows', () => expect(defaultPageSize).toBe(15))
it.each([[0, 15, 0], [15, 15, 0], [16, 15, 15], [30, 15, 15], [31, 15, 30], [11, 3, 9], [201, 200, 200]])(
  'last page of %i rows at size %i starts at %i',
  (total, size, expected) => expect(lastOffset(total, size)).toBe(expected),
)
