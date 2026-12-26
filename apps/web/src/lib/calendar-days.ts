/** Days as `YYYY-MM-DD`, with no clock and no timezone in them, so no zone can move one to the day beside it. */
const DAY_MS = 86_400_000

/** Read at noon in UTC, and only ever shown in UTC. */
const noonOf = (day: string) => new Date(`${day}T12:00:00Z`)

export const addDays = (day: string, count: number) =>
  new Date(noonOf(day).getTime() + count * DAY_MS).toISOString().slice(0, 10)

/** The week a day falls in, from its Monday. */
export function weekOf(day: string): string[] {
  const sinceMonday = (noonOf(day).getUTCDay() + 6) % 7
  return Array.from({ length: 7 }, (_, i) => addDays(day, i - sinceMonday))
}

export const nameDay = (day: string, format: Intl.DateTimeFormatOptions) =>
  noonOf(day).toLocaleDateString('en-US', { ...format, timeZone: 'UTC' })
