import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { AppointmentItem } from '@/lib/api-types'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'
import { keys, fetchers } from '@/lib/queries'
import { useAgentZone } from '@/hooks/useAgentZone'
import { formatCaller, formatTime, dayKey } from '@/lib/formatters'
import { addDays, nameDay, weekOf } from '@/lib/calendar-days'
import { appointmentStatusConfig } from '@/lib/status-config'
import { cn } from '@/lib/utils'

const GRID =
  'grid grid-cols-[72px_minmax(0,1fr)_86px] items-center gap-3 @md:grid-cols-[72px_minmax(0,5fr)_minmax(0,4fr)_58px_86px]'

function minutesBetween(a: string | null, b: string | null): number | null {
  if (!a || !b) return null
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000)
}

export function AppointmentsPage() {
  const zone = useAgentZone()
  const { data, isLoading } = useQuery({
    queryKey: keys.appointments,
    queryFn: fetchers.appointments,
  })
  const appointments = useMemo(() => data ?? [], [data])

  const [now] = useState(() => new Date().toISOString())
  const today = dayKey(now, zone)
  const [chosen, setChosen] = useState<string | null>(null)
  // Today by the business's clock, which is only known once its settings have loaded.
  const selected = chosen ?? today
  const week = weekOf(selected)

  const byDay = useMemo(() => {
    const map = new Map<string, AppointmentItem[]>()
    for (const a of appointments) {
      if (!a.startTime) continue
      const key = dayKey(a.startTime, zone)
      const list = map.get(key)
      if (list) list.push(a)
      else map.set(key, [a])
    }
    for (const list of map.values()) {
      list.sort((x, y) => (x.startTime ?? '').localeCompare(y.startTime ?? ''))
    }
    return map
  }, [appointments, zone])

  const undated = useMemo(() => appointments.filter((a) => !a.startTime), [appointments])
  const shown = byDay.get(selected) ?? []
  const booked = shown.filter(({ status }) => status === 'confirmed')

  const totalMinutes = booked.reduce(
    (sum, a) => sum + (minutesBetween(a.startTime, a.endTime) ?? 0),
    0,
  )

  return (
    <PageContainer>
      <PageHeader title="Appointments" description="What your agent has booked" />

      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous week"
          onClick={() => setChosen(addDays(selected, -7))}
        >
          <ChevronLeft />
        </Button>
        <div className="flex flex-1 justify-between">
          {week.map((key) => {
            const count = byDay.get(key)?.length ?? 0
            const on = key === selected
            return (
              <button
                key={key}
                type="button"
                onClick={() => setChosen(key)}
                aria-pressed={on}
                className={cn(
                  'flex w-[13%] flex-col items-center gap-1.5 rounded-lg py-2 transition-colors',
                  on ? 'bg-selected' : 'hover:bg-hover',
                )}
              >
                <span className="text-muted-foreground">
                  {nameDay(key, { weekday: 'short' })}
                </span>
                <span
                  className={cn(
                    'text-base tabular-nums',
                    on ? 'font-semibold text-foreground' : 'text-foreground',
                    count === 0 && !on && 'text-muted-foreground',
                  )}
                >
                  {nameDay(key, { day: 'numeric' })}
                </span>
                <span className="flex h-1.5 items-center gap-[3px]">
                  {Array.from({ length: Math.min(count, 5) }, (_, i) => (
                    <span
                      key={i}
                      className={cn(
                        'size-1 rounded-full',
                        on ? 'bg-primary' : 'bg-muted-foreground',
                      )}
                    />
                  ))}
                </span>
              </button>
            )
          })}
        </div>
        <Button
          variant="outline"
          size="icon"
          aria-label="Next week"
          onClick={() => setChosen(addDays(selected, 7))}
        >
          <ChevronRight />
        </Button>
      </div>

      <div className="mt-7 flex items-baseline justify-between px-2.5 pb-1.5">
        <h2 className="font-medium text-muted-foreground">
          {selected === today
            ? 'Today'
            : nameDay(selected, { weekday: 'long', month: 'long', day: 'numeric' })}
        </h2>
        <span className="text-muted-foreground tabular-nums">
          {booked.length > 0 &&
            `${booked.length} booked${totalMinutes > 0 ? `, ${Math.round((totalMinutes / 60) * 10) / 10} hr` : ''}`}
        </span>
      </div>
      <div className="border-t border-border">
        {isLoading ? (
          <div className="flex flex-col gap-2 pt-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <p className="px-2.5 py-3.5 text-muted-foreground">Nothing booked</p>
        ) : (
          shown.map((a) => {
            const mins = minutesBetween(a.startTime, a.endTime)
            return (
              <div
                key={a.id}
                className={`${GRID} min-h-9 rounded-lg px-2.5 py-1.5 hover:bg-hover`}
              >
                <span className="text-muted-foreground tabular-nums">
                  {a.startTime ? formatTime(a.startTime, zone) : ''}
                </span>
                <span className="truncate text-foreground">
                  {a.service}
                  <span className="text-muted-foreground">
                    {a.isTest && ' · Test'}
                    {a.status === 'confirmed' &&
                      !a.calendarWrittenAt &&
                      ' · Not in your calendar yet'}
                  </span>
                  <span className="block truncate text-muted-foreground @md:hidden">
                    {formatCaller(a.callerName, a.callerPhone)}
                  </span>
                </span>
                <span className="hidden truncate text-muted-foreground @md:block">
                  {formatCaller(a.callerName, a.callerPhone)}
                </span>
                <span className="hidden text-right text-muted-foreground tabular-nums @md:block">
                  {mins ? `${mins} min` : ''}
                </span>
                <span className="text-right">
                  <StatusBadge value={a.status} config={appointmentStatusConfig} />
                </span>
              </div>
            )
          })
        )}
      </div>

      {undated.length > 0 && (
        <p className="mt-5 px-2.5 text-muted-foreground">
          {undated.length}{' '}
          {undated.length === 1 ? 'appointment has' : 'appointments have'} no time yet and
          {undated.length === 1 ? " isn't" : " aren't"} shown on any day.
        </p>
      )}
    </PageContainer>
  )
}
