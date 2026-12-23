import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { Calendar, Phone } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { CALENDAR_SCOPES } from '@receptionist/shared'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { authClient } from '@/lib/auth-client'
import { authMessage } from '@/lib/auth-messages'
import { client } from '@/lib/client'
import { calendarQuery, keys, signInOptionsQuery } from '@/lib/queries'
import { formatPhone } from '@/lib/formatters'
import type { AppSettings, BookableCalendar } from '@/lib/api-types'
import { cn } from '@/lib/utils'
import { Section, SubRow, MEASURE } from './SettingsList'

type Open = 'phone' | 'calendar' | null

/** Where Google sends the owner back to, with the drawer open to pick a calendar. */
const CALENDAR_DRAWER = '/settings?tab=connections&open=calendar'

/** Two linked accounts can hold a calendar with the same id. */
const optionKey = (calendar: BookableCalendar) => `${calendar.accountId} ${calendar.id}`

function ConnectionRow({
  icon: Icon,
  title,
  description,
  connected,
  onOpen,
  actionLabel,
}: {
  icon: typeof Phone
  title: string
  description: string
  connected: boolean
  onOpen: () => void
  actionLabel: string
}) {
  return (
    <li className="flex items-center justify-between gap-5 border-t border-border/60 p-4 first:border-t-0">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sunk-1 text-secondary-foreground">
          <Icon className="size-[17px]" strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <p className="font-medium text-foreground">{title}</p>
          <p className={cn(MEASURE, 'text-muted-foreground')}>{description}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3.5">
        {connected && <span className="font-medium text-foreground">Connected</span>}
        <Button variant="outline" size="sm" onClick={onOpen}>
          {actionLabel}
        </Button>
      </div>
    </li>
  )
}

export function ConnectionsPanel({ settings }: { settings: AppSettings }) {
  const qc = useQueryClient()
  const [params] = useSearchParams()
  const [open, setOpen] = useState<Open>(
    params.get('open') === 'calendar' ? 'calendar' : null,
  )
  const [choice, setChoice] = useState<string | null>(null)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)

  const phone = settings.business.phoneNumber
  const { calendarChosen } = settings.business

  const calendar = useQuery(calendarQuery)
  const { data: signInOptions } = useQuery(signInOptionsQuery)
  const calendars = calendar.data?.calendars ?? []
  const connected = calendar.data?.connected ?? null
  const broken = calendar.data?.broken ?? false
  const connectedKey = connected && optionKey(connected)
  const selected = calendars.find((option) => optionKey(option) === choice)

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.settings }),
      qc.invalidateQueries(calendarQuery),
    ])

  const selectCalendar = useMutation({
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

  const disconnect = useMutation({
    mutationFn: () => parseResponse(client.admin.calendar.$delete()),
    onSuccess: async () => {
      await refresh()
      setOpen(null)
      toast.success('Calendar disconnected')
    },
  })

  /** Consent is asked for every time, since only then does Google send lasting access. */
  const openGoogle = useMutation({
    mutationFn: () =>
      authClient.linkSocial({
        provider: 'google',
        scopes: CALENDAR_SCOPES,
        additionalParams: { access_type: 'offline', prompt: 'select_account consent' },
        callbackURL: CALENDAR_DRAWER,
        errorCallbackURL: CALENDAR_DRAWER,
        fetchOptions: { throw: true },
      }),
  })
  const openingGoogle = openGoogle.isPending || openGoogle.isSuccess

  return (
    <div>
      <Section title="Connections" lede="What your agent is connected to.">
        <ConnectionRow
          icon={Phone}
          title="Phone number"
          description={phone ? 'The number your customers call.' : 'Not set up yet.'}
          connected={!!phone}
          onOpen={() => setOpen('phone')}
          actionLabel="Manage"
        />
        <ConnectionRow
          icon={Calendar}
          title="Google Calendar"
          description={
            broken
              ? "Your agent can't reach this calendar any more, so it can't book."
              : calendarChosen
                ? 'Where your agent checks free time and writes appointments.'
                : 'Connect one so your agent can check times and book.'
          }
          connected={!!connected}
          onOpen={() => setOpen('calendar')}
          actionLabel={calendarChosen && !broken ? 'Manage' : 'Connect'}
        />
      </Section>

      <Sheet open={open === 'phone'} onOpenChange={(v) => !v && setOpen(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Phone number</SheetTitle>
            <SheetDescription className="tabular-nums">
              {phone ? formatPhone(phone) : 'Not provisioned yet'}
            </SheetDescription>
          </SheetHeader>
          <div>
            <SubRow
              title="Your agent answers this number"
              description="Every call to this number reaches your agent."
            >
              <Switch checked disabled aria-label="Your agent answers this number" />
            </SubRow>
            <SubRow
              title="Transfer to a human"
              description="Passes a live call to a number you choose."
            >
              <Button variant="outline" size="sm" disabled>
                Not available yet
              </Button>
            </SubRow>
            <SubRow
              title="Text confirmations"
              description="Sent after a booking, and the day before."
            >
              <Button variant="outline" size="sm" disabled>
                Not available yet
              </Button>
            </SubRow>
            <p className="mt-4 rounded-lg bg-sunk-1 p-3 text-muted-foreground">
              Transfer and texts both need the carrier upgrade, and texts also need
              carrier registration, which takes a few weeks.
            </p>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={open === 'calendar'} onOpenChange={(v) => !v && setOpen(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Google Calendar</SheetTitle>
            <SheetDescription>
              {connected ? `Writing to ${connected.name}` : 'Not connected'}
            </SheetDescription>
          </SheetHeader>

          <div className="flex flex-col gap-3">
            {params.has('error') && !connected && (
              <p role="alert" className="text-destructive">
                {authMessage(params.get('error'))}
              </p>
            )}
            {broken && (
              <p className="text-foreground">
                Google no longer lets your agent into the calendar you chose. Connect it
                again to go on booking.
              </p>
            )}

            {calendar.isPending ? (
              <Skeleton className="h-8 w-full" />
            ) : !calendar.data ? (
              <>
                <p className="text-muted-foreground">
                  Google Calendar isn't answering. Try again in a moment.
                </p>
                <Button
                  variant="outline"
                  className="self-start"
                  onClick={() => calendar.refetch()}
                >
                  Try again
                </Button>
              </>
            ) : (
              <>
                {calendars.length > 0 && (
                  <SubRow
                    title="Calendar"
                    description="Where your agent writes appointments."
                  >
                    <Select
                      value={choice ?? connectedKey ?? ''}
                      onValueChange={(value) => setChoice(value ?? null)}
                    >
                      <SelectTrigger className="w-field-md">
                        {/* Base UI renders the value rather than the label without this. */}
                        <SelectValue placeholder="Pick a calendar">
                          {(value) =>
                            calendars.find((option) => optionKey(option) === value)
                              ?.name ?? 'Pick a calendar'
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
                  </SubRow>
                )}
                {signInOptions?.googleConfigured === false ? (
                  <p className="text-muted-foreground">
                    Google isn't set up on this server yet. The person who runs it can add
                    it.
                  </p>
                ) : (
                  <Button
                    variant={calendars.length > 0 ? 'outline' : 'default'}
                    className="self-start"
                    onClick={() => openGoogle.mutate()}
                    disabled={openingGoogle}
                  >
                    <Calendar />
                    {openingGoogle
                      ? 'Opening Google'
                      : calendars.length > 0
                        ? 'Use another Google account'
                        : 'Connect Google Calendar'}
                  </Button>
                )}
                {(calendarChosen || calendars.length > 0) && (
                  <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-3">
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => setConfirmDisconnect(true)}
                      disabled={!calendarChosen || disconnect.isPending}
                    >
                      Disconnect
                    </Button>
                    {calendars.length > 0 && (
                      <Button
                        size="sm"
                        onClick={() => selected && selectCalendar.mutate(selected)}
                        disabled={
                          !selected || choice === connectedKey || selectCalendar.isPending
                        }
                      >
                        {selectCalendar.isPending ? 'Saving' : 'Use this calendar'}
                      </Button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        title="Disconnect this calendar?"
        description="Your agent stops checking times and booking. Existing appointments stay in the calendar."
        confirmLabel="Disconnect"
        variant="destructive"
        onConfirm={async () => {
          await disconnect.mutateAsync()
        }}
      />
    </div>
  )
}
