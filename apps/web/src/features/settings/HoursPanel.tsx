import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NumberField } from '@/components/ui/number-field'
import { DatePicker } from '@/components/ui/date-picker'
import { Switch } from '@/components/ui/switch'
import { RecordDrawer } from '@/components/ui/record-drawer'
import { useRecordDraft } from '@/hooks/useRecordDraft'
import { client } from '@/lib/client'
import { keys } from '@/lib/queries'
import { formatDate, UNIT } from '@/lib/formatters'
import type {
  AppSettings,
  BookingPolicy,
  BusinessHours,
  HoursException,
  TimeInterval,
  Weekday,
} from '@/lib/api-types'
import { Section, Row, SubRow } from '@/components/ui/settings-list'
import { useServerSeed } from './useServerSeed'
import { SaveBar } from '@/components/ui/save-bar'
import { SettingsPage } from './SettingsPage'

const DAYS: { day: Weekday; label: string }[] = [
  { day: 'mon', label: 'Monday' },
  { day: 'tue', label: 'Tuesday' },
  { day: 'wed', label: 'Wednesday' },
  { day: 'thu', label: 'Thursday' },
  { day: 'fri', label: 'Friday' },
  { day: 'sat', label: 'Saturday' },
  { day: 'sun', label: 'Sunday' },
]

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

/** The server's rules again, so a problem shows next to the field. The API is
 *  reachable without this form, so it duplicates rather than replaces. */
function intervalProblem(intervals: TimeInterval[]): string | null {
  for (const i of intervals) {
    if (!i.start || !i.end) return 'Fill in both times'
    if (toMinutes(i.end) <= toMinutes(i.start)) return 'Closing must be after opening'
  }
  const sorted = [...intervals].sort((a, b) => toMinutes(a.start) - toMinutes(b.start))
  for (let i = 1; i < sorted.length; i++) {
    if (toMinutes(sorted[i]!.start) < toMinutes(sorted[i - 1]!.end)) {
      return "Periods on the same day can't overlap"
    }
  }
  return null
}

/** An hour after the day's last one, for as long as the day allows. */
function nextInterval(intervals: TimeInterval[]): TimeInterval {
  const last = Math.max(...intervals.map(({ end }) => toMinutes(end)))
  const toTime = (minutes: number) =>
    `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  const latest = 24 * 60 - 1
  return {
    start: toTime(Math.min(last + 60, latest)),
    end: toTime(Math.min(last + 4 * 60, latest)),
  }
}

/** A phone opens its own time picker from anywhere in the field, so the icon only takes room there. */
const TIME_FIELD =
  'w-field-sm min-w-0 max-md:[&::-webkit-calendar-picker-indicator]:hidden'

function Interval({
  interval,
  onChange,
  onRemove,
}: {
  interval: TimeInterval
  onChange: (patch: Partial<TimeInterval>) => void
  onRemove: () => void
}) {
  return (
    <div className="flex max-w-full items-center gap-2">
      <Input
        type="time"
        value={interval.start}
        onChange={(e) => onChange({ start: e.target.value })}
        className={TIME_FIELD}
        aria-label="Opens at"
      />
      <span className="text-muted-foreground">to</span>
      <Input
        type="time"
        value={interval.end}
        onChange={(e) => onChange({ end: e.target.value })}
        className={TIME_FIELD}
        aria-label="Closes at"
      />
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onRemove}
        aria-label="Remove this period"
      >
        <X />
      </Button>
    </div>
  )
}

export function HoursPanel({ settings }: { settings: AppSettings }) {
  const qc = useQueryClient()
  const server = settings.business

  const [hours, setHours] = useState<BusinessHours>(server.businessHours)
  const [policy, setPolicy] = useState<BookingPolicy>(server.bookingPolicy)
  /* `index: null` is a date being added, which joins the list only on save. */
  const {
    draft,
    open: drawerOpen,
    edit: editDraft,
    patch: patchDraft,
    close: closeDrawer,
    reset: resetDraft,
    clear: clearDraft,
  } = useRecordDraft<{ index: number | null; value: HoursException }>()

  const dayProblems = DAYS.map(({ day }) => intervalProblem(hours.weekly[day]))
  const exceptionProblems = hours.exceptions.map((e) => intervalProblem(e.intervals))
  const hasProblem = [...dayProblems, ...exceptionProblems].some(Boolean)

  const changes = useMemo(() => {
    const out: string[] = []
    if (JSON.stringify(hours.weekly) !== JSON.stringify(server.businessHours.weekly)) {
      out.push('opening hours')
    }
    if (
      JSON.stringify(hours.exceptions) !== JSON.stringify(server.businessHours.exceptions)
    ) {
      out.push('holidays')
    }
    if (JSON.stringify(policy) !== JSON.stringify(server.bookingPolicy)) {
      out.push('booking window')
    }
    return out
  }, [hours, policy, server])

  /* A save re-seeds so the saved shape is the one on screen. A background
     refetch must not, or it eats an unsaved edit. */
  const expectReseed = useServerSeed(server, changes.length > 0, () => {
    setHours(server.businessHours)
    setPolicy(server.bookingPolicy)
    resetDraft()
  })

  const save = useMutation({
    mutationFn: () =>
      parseResponse(
        client.admin.settings.$patch({
          json: { business: { businessHours: hours, bookingPolicy: policy } },
        }),
      ),
    onSuccess: async () => {
      expectReseed()
      await qc.invalidateQueries({ queryKey: keys.settings })
      toast.success('Hours saved')
    },
  })

  // The hours start filled in, so an owner who agrees with them has nothing to save.
  const { mutate: markHoursSeen } = useMutation({
    mutationFn: () =>
      parseResponse(
        client.admin.settings.$patch({ json: { setup: { hoursSeen: true } } }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.settings }),
  })
  const { hoursSeen } = settings.setup
  useEffect(() => {
    if (!hoursSeen) markHoursSeen()
  }, [hoursSeen, markHoursSeen])

  function setDay(day: Weekday, intervals: TimeInterval[]) {
    setHours((h) => ({ ...h, weekly: { ...h.weekly, [day]: intervals } }))
  }

  function setExceptions(exceptions: HoursException[]) {
    setHours((h) => ({ ...h, exceptions }))
  }

  const patch = (next: Partial<HoursException>) =>
    patchDraft((d) => ({ ...d, value: { ...d.value, ...next } }))

  function commit() {
    if (!draft) return
    setExceptions(
      draft.index === null
        ? [...hours.exceptions, draft.value]
        : hours.exceptions.map((e, i) => (i === draft.index ? draft.value : e)),
    )
    closeDrawer()
  }

  function removeDraft() {
    if (draft && draft.index !== null) {
      setExceptions(hours.exceptions.filter((_, i) => i !== draft.index))
    }
    closeDrawer()
  }

  return (
    <SettingsPage title="Hours and booking" description="When your agent can book">
      <Section title="Opening hours">
        {DAYS.map(({ day, label }, dayIndex) => {
          const intervals = hours.weekly[day]
          const open = intervals.length > 0
          const problem = dayProblems[dayIndex]
          return (
            <li
              key={day}
              className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3 mx-4 border-t border-border py-4 first:border-t-0"
            >
              <div className="flex min-w-0 items-center gap-3 pt-1">
                <Switch
                  checked={open}
                  onCheckedChange={(on) =>
                    setDay(day, on ? [{ start: '09:00', end: '17:00' }] : [])
                  }
                  aria-label={`Open on ${label}`}
                />
                <span className="font-medium text-foreground">{label}</span>
              </div>

              <div className="ml-auto flex min-w-0 flex-col items-end gap-2">
                {!open ? (
                  <span className="pt-1.5 text-muted-foreground">Closed</span>
                ) : (
                  <>
                    {intervals.map((interval, i) => (
                      <Interval
                        key={i}
                        interval={interval}
                        onChange={(patch) =>
                          setDay(
                            day,
                            intervals.map((v, idx) =>
                              idx === i ? { ...v, ...patch } : v,
                            ),
                          )
                        }
                        onRemove={() =>
                          setDay(
                            day,
                            intervals.filter((_, idx) => idx !== i),
                          )
                        }
                      />
                    ))}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDay(day, [...intervals, nextInterval(intervals)])}
                    >
                      <Plus />
                      Add a period
                    </Button>
                  </>
                )}
                {problem && <p className="text-destructive">{problem}</p>}
              </div>
            </li>
          )
        })}
      </Section>

      <Section
        title="Holidays"
        lede="These days replace your weekly hours"
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              editDraft({ index: null, value: { date: '', intervals: [], label: '' } })
            }
          >
            <Plus />
            Add a date
          </Button>
        }
        empty={hours.exceptions.length === 0}
      >
        {hours.exceptions.map((exception, i) => (
          <Row
            key={i}
            title={exception.date ? formatDate(`${exception.date}T12:00:00`) : 'New date'}
            description={
              exception.intervals.length === 0
                ? `${exception.label || 'Closed'}. Closed all day.`
                : `${exception.label || 'Open'}. ${exception.intervals[0]!.start} to ${exception.intervals[0]!.end}.`
            }
          >
            <Button
              variant="outline"
              size="sm"
              onClick={() => editDraft({ index: i, value: exception })}
            >
              Edit
            </Button>
          </Row>
        ))}
      </Section>

      {draft && (
        <RecordDrawer
          open={drawerOpen}
          onOpenChange={(v) => !v && closeDrawer()}
          onClosed={clearDraft}
          title={draft.index === null ? 'New date' : draft.value.label || 'Holiday'}
          saveLabel="Done"
          saveDisabled={!draft.value.date || !!intervalProblem(draft.value.intervals)}
          onSave={commit}
          onRemove={draft.index === null ? undefined : removeDraft}
          removeLabel="Delete date"
        >
          <SubRow title="Date" htmlFor="hol-date">
            <DatePicker
              id="hol-date"
              value={draft.value.date}
              onChange={(date) => patch({ date })}
              className="w-field-md"
            />
          </SubRow>
          <SubRow
            title="Reason"
            description="Your agent may tell callers"
            htmlFor="hol-reason"
          >
            <Input
              id="hol-reason"
              className="w-field-md"
              value={draft.value.label ?? ''}
              onChange={(e) => patch({ label: e.target.value })}
            />
          </SubRow>
          <SubRow title="Open">
            <Switch
              checked={draft.value.intervals.length > 0}
              onCheckedChange={(on) =>
                patch({ intervals: on ? [{ start: '09:00', end: '17:00' }] : [] })
              }
              aria-label="Open"
            />
          </SubRow>
          {draft.value.intervals.map((interval, j) => (
            <SubRow key={j} title="Hours">
              <Interval
                interval={interval}
                onChange={(next) =>
                  patch({
                    intervals: draft.value.intervals.map((v, idx) =>
                      idx === j ? { ...v, ...next } : v,
                    ),
                  })
                }
                onRemove={() =>
                  patch({
                    intervals: draft.value.intervals.filter((_, idx) => idx !== j),
                  })
                }
              />
            </SubRow>
          ))}
          {intervalProblem(draft.value.intervals) && (
            <p className="pt-2 text-destructive">
              {intervalProblem(draft.value.intervals)}
            </p>
          )}
        </RecordDrawer>
      )}

      <Section title="Booking window">
        <Row title="Minimum notice" htmlFor="min-notice">
          <NumberField
            id="min-notice"
            label="Minimum notice in minutes"
            unit={UNIT.minutes}
            value={policy.minNoticeMinutes}
            onChange={(minNoticeMinutes) =>
              setPolicy((p) => ({ ...p, minNoticeMinutes }))
            }
          />
        </Row>
        <Row title="Days ahead" htmlFor="max-advance">
          <NumberField
            id="max-advance"
            label="Furthest ahead in days"
            unit={UNIT.days}
            value={policy.maxAdvanceDays}
            onChange={(maxAdvanceDays) => setPolicy((p) => ({ ...p, maxAdvanceDays }))}
          />
        </Row>
      </Section>

      <SaveBar
        changes={changes}
        problem={hasProblem ? 'Some opening hours need correcting.' : null}
        saving={save.isPending}
        onSave={() => save.mutate()}
        onDiscard={() => {
          setHours(server.businessHours)
          setPolicy(server.bookingPolicy)
          resetDraft()
        }}
      />
    </SettingsPage>
  )
}
