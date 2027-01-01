import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { SaveBar } from '@/components/ui/save-bar'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Row, Section } from '@/components/ui/settings-list'
import { Skeleton } from '@/components/ui/skeleton'
import type { BookableCalendar, CalendarStatus } from '@/lib/api-types'
import { authClient } from '@/lib/auth-client'
import { authMessage } from '@/lib/auth-messages'
import { client } from '@/lib/client'
import { calendarQuery, keys } from '@/lib/queries'
import { GOOGLE_CALENDAR } from './catalog'
import { DisconnectButton } from './DisconnectButton'
import { IntegrationLayout } from './IntegrationLayout'

/** Where Google sends the owner back to. */
const THIS_PAGE = '/integrations/google-calendar'

/** Two linked accounts can hold a calendar with the same id. */
const optionKey = (calendar: BookableCalendar) => `${calendar.accountId} ${calendar.id}`

function useRefreshCalendar() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.settings }),
      qc.invalidateQueries(calendarQuery),
    ])
}

function ChooseCalendar({ status }: { status: CalendarStatus }) {
  const refresh = useRefreshCalendar()
  const [picked, setPicked] = useState<string | null>(null)
  const { calendars, connected } = status
  const saved = connected && optionKey(connected)
  const value = picked ?? saved
  const selected = calendars.find((option) => optionKey(option) === value)

  const choose = useMutation({
    mutationFn: ({ accountId, id }: BookableCalendar) =>
      parseResponse(
        client.admin.calendar.$patch({ json: { accountId, calendarId: id } }),
      ),
    onSuccess: async () => {
      await refresh()
      setPicked(null)
      toast.success('Calendar saved')
    },
  })

  return (
    <>
      <Row title="Calendar" htmlFor="calendar">
        <Select value={value ?? ''} onValueChange={setPicked}>
          <SelectTrigger id="calendar" className="w-field-lg max-w-full">
            {/* Base UI renders the value rather than the label without this. */}
            <SelectValue>{selected?.name ?? 'Pick a calendar'}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {calendars.map((option) => (
              <SelectItem key={optionKey(option)} value={optionKey(option)}>
                {option.name}
                {option.primary ? ' (main)' : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>
      <SaveBar
        changes={selected && value !== saved ? ['calendar'] : []}
        saving={choose.isPending}
        onSave={() => selected && choose.mutate(selected)}
        onDiscard={() => setPicked(null)}
      />
    </>
  )
}

function DisconnectCalendar() {
  const refresh = useRefreshCalendar()
  const disconnect = useMutation({
    mutationFn: () => parseResponse(client.admin.calendar.$delete()),
    onSuccess: async () => {
      await refresh()
      toast.success('Calendar disconnected')
    },
  })

  return (
    <DisconnectButton
      verb="Disconnect"
      title="Disconnect Google Calendar?"
      description="Your agent will stop booking. Appointments stay in the calendar, and DeskRoute keeps its access to your Google account."
      onConfirm={() => disconnect.mutateAsync()}
    />
  )
}

/** Consent is asked for every time, since only then does Google send lasting access. */
function OpenGoogle({ status }: { status: CalendarStatus }) {
  const hasCalendars = status.calendars.length > 0
  const open = useMutation({
    mutationFn: () =>
      authClient.linkSocial({
        provider: 'google',
        scopes: status.scopes,
        additionalParams: { access_type: 'offline', prompt: 'select_account consent' },
        callbackURL: THIS_PAGE,
        errorCallbackURL: THIS_PAGE,
        fetchOptions: { throw: true },
      }),
  })
  const opening = open.isPending || open.isSuccess

  return (
    <Button
      variant={hasCalendars ? 'outline' : 'default'}
      onClick={() => open.mutate()}
      disabled={opening}
    >
      {opening ? 'Opening Google' : hasCalendars ? 'Change account' : 'Connect'}
    </Button>
  )
}

export function GoogleCalendarPage() {
  const [params] = useSearchParams()
  const { data: status, isPending, refetch } = useQuery(calendarQuery)
  const problem =
    params.has('error') && !status?.connected
      ? authMessage(params.get('error'))
      : status?.broken
        ? status.calendars.length > 0
          ? "The calendar you chose isn't available. Choose another calendar."
          : "DeskRoute lost access to your Google account. Your agent can't book until you connect again."
        : status?.isMissingPermission
          ? 'Your agent needs every permission that Google asks about. Connect again and allow them all.'
          : null

  return (
    <IntegrationLayout
      name="Google Calendar"
      identity={GOOGLE_CALENDAR}
      usedFor="Appointments"
      status={status?.broken ? 'Reconnect' : status?.connected ? 'In use' : null}
    >
      {problem && (
        <p role="alert" className="mb-5 text-destructive">
          {problem}
        </p>
      )}
      {isPending ? (
        <Skeleton className="h-28 w-full rounded-xl" />
      ) : (
        <Section title="Calendar">
          {!status ? (
            <Row title="Google account" description="The calendar couldn't be checked">
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            </Row>
          ) : !status.googleConfigured ? (
            <Row
              title="Google account"
              description="Needs a Google app of your own. SELFHOST.md has the steps."
            />
          ) : (
            <>
              <Row title="Google account">
                <OpenGoogle status={status} />
              </Row>
              {status.calendars.length > 0 && <ChooseCalendar status={status} />}
            </>
          )}
        </Section>
      )}
      {(status?.connected || status?.broken) && <DisconnectCalendar />}
    </IntegrationLayout>
  )
}
