import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Section, Row } from '@/components/ui/settings-list'
import { Skeleton } from '@/components/ui/skeleton'
import { useAgentZone } from '@/hooks/useAgentZone'
import { BackLink } from '@/layout/BackLink'
import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'
import type { AppSettings } from '@/lib/api-types'
import { client } from '@/lib/client'
import { formatDateTime, formatPhone } from '@/lib/formatters'
import { fetchers, keys } from '@/lib/queries'

const CHECK_AGAIN_MS = 3000

type Line = NonNullable<AppSettings['business']['phoneNumber']>

/** The API keeps a number as digits after a plus, however the owner writes it. */
const withoutSpacing = (written: string) => written.replace(/[\s().-]/g, '')

function useSaveNumber(onSaved?: () => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (json: { number: string; forwardedFrom: string | null }) =>
      parseResponse(client.admin['phone-number'].$put({ json })),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.settings })
      onSaved?.()
    },
  })
}

function NewNumber() {
  const [number, setNumber] = useState('')
  const save = useSaveNumber()

  return (
    <Row
      stacked
      htmlFor="phone-number"
      title="Number"
      description="From Twilio, Telnyx or another provider"
    >
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate({ number, forwardedFrom: null })
        }}
      >
        <Input
          id="phone-number"
          type="tel"
          autoComplete="off"
          placeholder="+1 503 555 0142"
          className="max-w-field-lg flex-1"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
        />
        <Button type="submit" disabled={!number.trim() || save.isPending}>
          {save.isPending ? 'Adding' : 'Add number'}
        </Button>
      </form>
    </Row>
  )
}

function SipAddress({ address }: { address: string }) {
  const copy = () =>
    navigator.clipboard.writeText(address).then(
      () => toast.success('Address copied'),
      () => toast.error("The address wasn't copied. Select it and copy it by hand."),
    )

  return (
    <Row stacked title="SIP address" description="Where your provider sends calls">
      <div className="flex items-center gap-1 rounded-lg bg-sunk-1 py-1 pr-1 pl-2.5">
        <code className="min-w-0 flex-1 break-all text-foreground">{address}</code>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Copy the address"
          onClick={() => void copy()}
        >
          <Copy />
        </Button>
      </div>
    </Row>
  )
}

function ExistingNumber({ line }: { line: Line }) {
  const [written, setWritten] = useState(line.forwardedFrom ?? '')
  const save = useSaveNumber(() => toast.success('Number saved'))
  const isUnchanged = withoutSpacing(written) === (line.forwardedFrom ?? '')

  return (
    <Row
      stacked
      htmlFor="existing-number"
      title="Forwarded number"
      description="Your existing number, if its calls are forwarded here"
    >
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate({ number: line.number, forwardedFrom: written.trim() || null })
        }}
      >
        <Input
          id="existing-number"
          type="tel"
          autoComplete="off"
          placeholder="Optional"
          className="max-w-field-lg flex-1"
          value={written}
          onChange={(e) => setWritten(e.target.value)}
        />
        <Button type="submit" variant="outline" disabled={isUnchanged || save.isPending}>
          {save.isPending ? 'Saving' : 'Save'}
        </Button>
      </form>
    </Row>
  )
}

function RemoveNumber() {
  const qc = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const remove = useMutation({
    mutationFn: () => parseResponse(client.admin['phone-number'].$delete()),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.settings })
      toast.success('Number removed')
    },
  })

  return (
    <>
      <Button variant="destructive" onClick={() => setConfirming(true)}>
        Remove number
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Remove this number?"
        description="Your agent stops answering its calls. The number stays with your provider."
        confirmLabel="Remove"
        variant="destructive"
        onConfirm={async () => {
          await remove.mutateAsync()
        }}
      />
    </>
  )
}

export function PhoneNumberPage() {
  const zone = useAgentZone()
  const { data: settings } = useQuery({
    queryKey: keys.settings,
    queryFn: fetchers.settings,
    // Nothing tells the browser that a call has arrived, so it asks while the owner watches.
    refetchInterval: ({ state }) => {
      const waiting = state.data?.business.phoneNumber
      return waiting && !waiting.lastCallAt ? CHECK_AGAIN_MS : false
    },
  })
  const line = settings?.business.phoneNumber

  return (
    <PageContainer size="form">
      <BackLink to="/integrations">Integrations</BackLink>
      <PageHeader
        title={line ? formatPhone(line.number) : 'Phone number'}
        description={
          <span role="status">
            {!line
              ? 'Where customers reach your agent'
              : line.lastCallAt
                ? `Connected · Last call ${formatDateTime(line.lastCallAt, zone)}`
                : 'Setup pending · Call the number to finish'}
          </span>
        }
      />

      {!settings ? (
        <Skeleton className="h-28 w-full rounded-xl" />
      ) : !settings.sipAddress ? (
        <p className="text-muted-foreground">
          Phone calls aren't available on this server yet. Ask whoever runs it to turn
          them on.
        </p>
      ) : !line ? (
        <Section title="Connection">
          <NewNumber />
        </Section>
      ) : (
        <>
          <Section title="Connection">
            <SipAddress address={settings.sipAddress} />
            <ExistingNumber line={line} />
          </Section>
          <RemoveNumber />
        </>
      )}
    </PageContainer>
  )
}
