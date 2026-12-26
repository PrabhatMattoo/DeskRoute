import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Section, Row } from '@/components/ui/settings-list'
import { Skeleton } from '@/components/ui/skeleton'
import { BackLink } from '@/layout/BackLink'
import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'
import type { BookableCalendar, CalendarStatus } from '@/lib/api-types'
import { authClient } from '@/lib/auth-client'
import { authMessage } from '@/lib/auth-messages'
import { client } from '@/lib/client'
import { calendarQuery, keys, signInOptionsQuery } from '@/lib/queries'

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
  const [choice, setChoice] = useState<string | null>(null)
  const { calendars, connected } = status
  const connectedKey = connected && optionKey(connected)
  const selected = calendars.find((option) => optionKey(option) === choice)

  const choose = useMutation({
    mutationFn: ({ accountId, id }: BookableCalendar) =>
      parseResponse(
        client.admin.calendar.$patch({ json: { accountId, calendarId: id } }),
      ),
    onSuccess: async () => {
      await refresh()
      setChoice(null)
      toast.success('Calendar connected. Your agent can book appointments.')
    },
  })

  return (
    <Section title="Connection">
      <Row stacked title="Calendar" description="Where your agent writes appointments">
        <div className="flex flex-wrap gap-2">
          <Select
            value={choice ?? connectedKey ?? ''}
            onValueChange={(value) => setChoice(value ?? null)}
          >
            <SelectTrigger className="w-field-md" aria-label="Calendar">
              {/* Base UI renders the value rather than the label without this. */}
              <SelectValue placeholder="Pick a calendar">
                {(value) =>
                  calendars.find((option) => optionKey(option) === value)?.name ??
                  'Pick a calendar'
                }
              </SelectValue>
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
          <Button
            onClick={() => selected && choose.mutate(selected)}
            disabled={!selected || choice === connectedKey || choose.isPending}
          >
            {choose.isPending ? 'Saving' : 'Use this calendar'}
          </Button>
        </div>
      </Row>
    </Section>
  )
}

function DisconnectCalendar() {
  const refresh = useRefreshCalendar()
  const [confirming, setConfirming] = useState(false)
  const disconnect = useMutation({
    mutationFn: () => parseResponse(client.admin.calendar.$delete()),
    onSuccess: async () => {
      await refresh()
      toast.success('Calendar disconnected')
    },
  })

  return (
    <>
      <Button variant="destructive" onClick={() => setConfirming(true)}>
        Disconnect
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Disconnect this calendar?"
        description="Your agent stops checking times and booking. Existing appointments stay in the calendar."
        confirmLabel="Disconnect"
        variant="destructive"
        onConfirm={async () => {
          await disconnect.mutateAsync()
        }}
      />
    </>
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
      {opening
        ? 'Opening Google'
        : hasCalendars
          ? 'Use another Google account'
          : 'Connect Google Calendar'}
    </Button>
  )
}

export function GoogleCalendarPage() {
  const [params] = useSearchParams()
  const { data: status, isPending, refetch } = useQuery(calendarQuery)
  const { data: signInOptions } = useQuery(signInOptionsQuery)
  const connected = status?.connected

  return (
    <PageContainer size="form">
      <BackLink to="/integrations">Integrations</BackLink>
      <PageHeader
        title="Google Calendar"
        description={
          connected
            ? `Connected · ${connected.name}`
            : 'Check availability and book appointments'
        }
      />

      {params.has('error') && !connected && (
        <p role="alert" className="mb-5 text-destructive">
          {authMessage(params.get('error'))}
        </p>
      )}
      {status?.broken && (
        <p className="mb-5 text-foreground">
          Google no longer lets your agent into the calendar you chose. Connect it again
          to go on booking.
        </p>
      )}

      {isPending ? (
        <Skeleton className="h-28 w-full rounded-xl" />
      ) : !status ? (
        <>
          <p className="mb-3 text-muted-foreground">
            Google Calendar isn't answering. Try again in a moment.
          </p>
          <Button variant="outline" onClick={() => refetch()}>
            Try again
          </Button>
        </>
      ) : (
        <>
          {status.calendars.length > 0 && <ChooseCalendar status={status} />}
          <div className="flex flex-wrap items-center gap-2">
            {signInOptions?.googleConfigured === false ? (
              <p className="text-muted-foreground">
                Google isn't set up on this server yet. The person who runs it can add it.
              </p>
            ) : (
              <OpenGoogle status={status} />
            )}
            {(connected || status.broken) && <DisconnectCalendar />}
          </div>
        </>
      )}
    </PageContainer>
  )
}
