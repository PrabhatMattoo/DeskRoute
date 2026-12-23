import { DetailedError } from 'hono/client'

/** The status the API or Better Auth answered with, or undefined when nothing answered. */
export function failureStatus(err: unknown): number | undefined {
  if (err instanceof DetailedError) return err.statusCode
  if (err instanceof Error && 'status' in err && typeof err.status === 'number') {
    return err.status
  }
  return undefined
}

/** An answer that asking again would not change. */
export function isRefusal(err: unknown): boolean {
  const status = failureStatus(err)
  return status !== undefined && status < 500
}

/** The API's own sentence when it sent one, as `detail` in its Problem Details. */
export function failureMessage(
  err: unknown,
  fallback = "DeskRoute isn't answering. Check your connection, then try again.",
): string {
  if (!(err instanceof DetailedError)) return fallback
  const detail: unknown = err.detail?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}
