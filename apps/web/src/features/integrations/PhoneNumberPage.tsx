import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SaveBar } from '@/components/ui/save-bar'
import { Row, Section } from '@/components/ui/settings-list'
import { Textarea } from '@/components/ui/textarea'
import { useAgentZone } from '@/hooks/useAgentZone'
import type { AppSettings } from '@/lib/api-types'
import { client } from '@/lib/client'
import { formatDateTime, formatPhone } from '@/lib/formatters'
import { keys } from '@/lib/queries'
import { PHONE_NUMBER } from './catalog'
import { DisconnectButton } from './DisconnectButton'
import { IntegrationLayout } from './IntegrationLayout'
import { isAwaitingAddresses, phoneStatus } from './status'

type Line = NonNullable<AppSettings['business']['phoneNumber']>

/** The API keeps a number as digits after a plus, however the owner writes it. */
const withoutSpacing = (written: string) => written.replace(/[\s().-]/g, '')

function useSaveNumber(onSaved?: () => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (json: {
      number: string
      forwardedFrom: string | null
      allowedAddresses: string | null
    }) => parseResponse(client.admin['phone-number'].$put({ json })),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.settings })
      onSaved?.()
    },
  })
}

/** Only on a LiveKit server of your own, where a call can also come straight from somebody's computer. */
function ProviderAddresses({
  value,
  onChange,
}: {
  value: string
  onChange: (written: string) => void
}) {
  return (
    <Row
      stacked
      htmlFor="provider-addresses"
      title="Provider's addresses"
      description="Only calls from these addresses reach your agent"
    >
      <Textarea
        id="provider-addresses"
        autoComplete="off"
        spellCheck={false}
        placeholder="54.172.60.0/30, 54.244.51.0/30"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Row>
  )
}

function NewNumber({ needsAddresses }: { needsAddresses: boolean }) {
  const [number, setNumber] = useState('')
  const [addresses, setAddresses] = useState('')
  const save = useSaveNumber()
  const isComplete = number.trim() && (addresses.trim() || !needsAddresses)

  return (
    <>
      {needsAddresses && <ProviderAddresses value={addresses} onChange={setAddresses} />}
      <Row htmlFor="phone-number" title="Number">
        <form
          className="flex w-field-xl max-w-full gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            save.mutate({
              number,
              forwardedFrom: null,
              allowedAddresses: needsAddresses ? addresses : null,
            })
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
          <Button type="submit" disabled={!isComplete || save.isPending}>
            {save.isPending ? 'Adding' : 'Add number'}
          </Button>
        </form>
      </Row>
    </>
  )
}

function SipAddress({ address }: { address: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address)
      toast.success('Address copied')
    } catch {
      toast.error(
        "The address couldn't be copied. Select the address and copy it by hand.",
      )
    }
  }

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

function LineSettings({ line, needsAddresses }: { line: Line; needsAddresses: boolean }) {
  const saved = {
    forwardedFrom: line.forwardedFrom ?? '',
    addresses: line.allowedAddresses?.join(', ') ?? '',
  }
  const [forwardedFrom, setForwardedFrom] = useState(saved.forwardedFrom)
  const [addresses, setAddresses] = useState(saved.addresses)
  const save = useSaveNumber(() => toast.success('Number saved'))
  const changes = [
    ...(withoutSpacing(forwardedFrom) === saved.forwardedFrom
      ? []
      : ['forwarded number']),
    ...(addresses.trim() === saved.addresses ? [] : ["provider's addresses"]),
  ]

  return (
    <>
      {needsAddresses && <ProviderAddresses value={addresses} onChange={setAddresses} />}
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
          value={forwardedFrom}
          onChange={(e) => setForwardedFrom(e.target.value)}
        />
      </Row>
      <SaveBar
        changes={changes}
        saving={save.isPending}
        onSave={() =>
          save.mutate({
            number: line.number,
            forwardedFrom: forwardedFrom.trim() || null,
            allowedAddresses: needsAddresses ? addresses : null,
          })
        }
        onDiscard={() => {
          setForwardedFrom(saved.forwardedFrom)
          setAddresses(saved.addresses)
        }}
      />
    </>
  )
}

function RemoveNumber({ number }: { number: string }) {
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
      title={`Remove ${formatPhone(number)}?`}
      description="Your agent will stop answering this number. The number stays with your provider."
      onConfirm={() => remove.mutateAsync()}
    />
  )
}

export function PhoneNumberPage({ settings }: { settings: AppSettings }) {
  const zone = useAgentZone()
  const line = settings.business.phoneNumber
  const needsAddresses = settings.needsProviderAddresses

  return (
    <IntegrationLayout
      name="Phone number"
      identity={PHONE_NUMBER}
      usedFor="Calls"
      status={phoneStatus(settings)}
    >
      <Section title="Number">
        {!settings.sipAddress ? (
          <Row
            title="Number"
            description="Phone calls aren't set up here. SELFHOST.md has the steps."
          />
        ) : !line ? (
          <NewNumber needsAddresses={needsAddresses} />
        ) : (
          <>
            <Row
              title="Number"
              description={
                isAwaitingAddresses(settings)
                  ? "This number can't be called until you add your provider's addresses"
                  : line.lastCallAt
                    ? `Last call ${formatDateTime(line.lastCallAt, zone)}`
                    : 'Call the number once to finish the setup'
              }
            >
              <span className="tabular-nums">{formatPhone(line.number)}</span>
            </Row>
            <SipAddress address={settings.sipAddress} />
            {/* Mounted again once saved, so the fields show the addresses as they were kept. */}
            <LineSettings
              key={JSON.stringify(line.allowedAddresses)}
              line={line}
              needsAddresses={needsAddresses}
            />
          </>
        )}
      </Section>
      {line && <RemoveNumber number={line.number} />}
    </IntegrationLayout>
  )
}
