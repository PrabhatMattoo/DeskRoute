import { expect, it } from 'vitest'
import { digitsToNumber } from '@/lib/formatters'

/** It becomes an appointment's length, and NaN there is a booking nobody can keep. */
it('reads a number from whatever is typed or pasted, and never NaN', () => {
  expect(digitsToNumber('45min')).toBe(45)
  expect(digitsToNumber('abc')).toBe(0)
})
