/** Always an explicit `timeZone`: the worker runs in UTC and the business does not. */

/** "Wed Aug 19, 2:00 PM". The comma before the time is where a person pauses. */
export function describeTime(start: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(new Date(start))
    .replace(",", "");
}

/** "Sunday, August 23", for a calendar date with no time of its own. */
export function describeDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(`${date}T00:00:00Z`));
}
