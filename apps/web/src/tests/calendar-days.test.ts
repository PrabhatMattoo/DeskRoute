import { expect, it } from 'vitest'
import { weekOf } from '@/lib/calendar-days'

/** A week that begins a day off shows every appointment under the wrong name. */
it('begins a week on its Monday, for a Sunday as well', () => {
  const week = weekOf('2027-01-03')
  expect(week[0]).toBe('2026-12-28')
  expect(week[6]).toBe('2027-01-03')
})
