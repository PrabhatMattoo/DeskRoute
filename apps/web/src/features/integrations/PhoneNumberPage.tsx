import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SaveBar } from '@/components/ui/save-bar'
import { Row, Section } from '@/components/ui/settings-list'
import { useAgentZone } from '@/hooks/useAgentZone'
import type { AppSettings } from '@/lib/api-types'
import { client } from '@/lib/client'
import { formatDateTime, formatPhone } from '@/lib/formatters'
import { keys } from '@/lib/queries'
import { PHONE_NUMBER } from './catalog'
import { DisconnectButton } from './DisconnectButton'
import { IntegrationLayout } from './IntegrationLayout'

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
    <Row htmlFor="phone-number" title="Number">
      <form
        className="flex w-field-xl max-w-full gap-2"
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
          className="min-w-0 flex-1"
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
    <Row
      stacked
      title="SIP address"
      description="Paste it into your phone provider's settings"
    >
      <div className="flex items-center gap-1 rounded-lg bg-hover py-1 pr-1 pl-2.5">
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

function ForwardedNumber({ line }: { line: Line }) {
  const [written, setWritten] = useState(line.forwardedFrom ?? '')
  const save = useSaveNumber(() => toast.success('Number saved'))
  const isUnchanged = withoutSpacing(written) === (line.forwardedFrom ?? '')

  return (
    <>
      <Row
        htmlFor="forwarded-number"
        title="Forwarded number"
        description="Another number that forwards here"
      >
        <Input
          id="forwarded-number"
          type="tel"
          autoComplete="off"
          placeholder="Optional"
          className="w-field-lg max-w-full"
          value={written}
          onChange={(e) => setWritten(e.target.value)}
        />
      </Row>
      <SaveBar
        changes={isUnchanged ? [] : ['forwarded number']}
        saving={save.isPending}
        onSave={() =>
          save.mutate({ number: line.number, forwardedFrom: written.trim() || null })
        }
        onDiscard={() => setWritten(line.forwardedFrom ?? '')}
      />
    </>
  )
}

function RemoveNumber() {
  const qc = useQueryClient()
  const remove = useMutation({
    mutationFn: () => parseResponse(client.admin['phone-number'].$delete()),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.settings })
      toast.success('Number removed')
    },
  })

  return (
    <DisconnectButton
      verb="Remove"
      title="Remove number"
      description="Your agent stops answering it. The number stays with your provider."
      onConfirm={() => remove.mutateAsync()}
    />
  )
}

export function PhoneNumberPage({ settings }: { settings: AppSettings }) {
  const zone = useAgentZone()
  const line = settings.business.phoneNumber

  return (
    <IntegrationLayout
      name="Phone number"
      identity={PHONE_NUMBER}
      usedFor="Calls"
      status={line ? (line.lastCallAt ? 'In use' : 'Setup pending') : null}
    >
      <Section title="Number">
        {!settings.sipAddress ? (
          <Row
            title="Number"
            description="Phone calls aren't set up on this server yet. The person who runs it can add them."
          />
        ) : !line ? (
          <NewNumber />
        ) : (
          <>
            <Row
              title="Number"
              description={
                line.lastCallAt
                  ? `Last call ${formatDateTime(line.lastCallAt, zone)}`
                  : 'Call it once to finish the setup'
              }
            >
              <span className="tabular-nums">{formatPhone(line.number)}</span>
            </Row>
            <SipAddress address={settings.sipAddress} />
            <ForwardedNumber line={line} />
          </>
        )}
      </Section>
      {line && <RemoveNumber />}
    </IntegrationLayout>
  )
}
