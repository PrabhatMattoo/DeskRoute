import type { CallOutcome, AppointmentStatus } from './api-types'

/** Green happened as it should, yellow waits on the owner, and red failed. The rest is quiet. */
export type StatusTone = 'good' | 'waiting' | 'quiet' | 'failed'

const toneClasses: Record<StatusTone, string> = {
  good: 'text-positive font-medium',
  waiting: 'text-attention font-medium',
  quiet: 'text-muted-foreground',
  failed: 'text-destructive font-medium',
}

export function toneToClasses(tone: StatusTone): string {
  return toneClasses[tone]
}

export type StatusEntry = { label: string; tone: StatusTone }

export const callOutcomeConfig: Record<CallOutcome, StatusEntry> = {
  booked: { label: 'Booked', tone: 'good' },
  question: { label: 'Question', tone: 'waiting' },
  answered: { label: 'Answered', tone: 'quiet' },
  abandoned: { label: 'Abandoned', tone: 'quiet' },
  error: { label: 'Error', tone: 'failed' },
}

export const appointmentStatusConfig: Record<AppointmentStatus, StatusEntry> = {
  confirmed: { label: 'Confirmed', tone: 'good' },
  requested: { label: 'Requested', tone: 'waiting' },
  cancelled: { label: 'Cancelled', tone: 'quiet' },
}

/** What stands in for a summary there isn't. */
export function withoutSummary(outcome: CallOutcome | null): string {
  if (!outcome) return 'Still running'
  return outcome === 'abandoned' ? 'Hung up during the greeting' : 'No summary'
}
