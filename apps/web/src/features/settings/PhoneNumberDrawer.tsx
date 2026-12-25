import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { useAgentZone } from '@/hooks/useAgentZone'
import type { AppSettings } from '@/lib/api-types'
import { client } from '@/lib/client'
import { formatDateTime, formatPhone } from '@/lib/formatters'
import { fetchers, keys } from '@/lib/queries'
import { SubRow } from './SettingsList'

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
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate({ number, forwardedFrom: null })
      }}
    >
      <SubRow
        stacked
        htmlFor="phone-number"
        title="Number"
        description="From Twilio, Telnyx or another provider"
      >
        <Input
          id="phone-number"
          type="tel"
          autoComplete="off"
          placeholder="+1 503 555 0142"
          className="w-full"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
        />
      </SubRow>
      <Button type="submit" className="mt-3" disabled={!number.trim() || save.isPending}>
        {save.isPending ? 'Adding' : 'Add number'}
      </Button>
    </form>
  )
}

function SipAddress({ address }: { address: string }) {
  const copy = () =>
    navigator.clipboard.writeText(address).then(
      () => toast.success('Address copied'),
      () => toast.error("The address wasn't copied. Select it and copy it by hand."),
    )

  return (
    <SubRow stacked title="SIP address" description="Where your provider sends calls">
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
    </SubRow>
  )
}

function ExistingNumber({ line }: { line: Line }) {
  const [written, setWritten] = useState(line.forwardedFrom ?? '')
  const save = useSaveNumber(() => toast.success('Number saved'))
  const isUnchanged = withoutSpacing(written) === (line.forwardedFrom ?? '')

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate({ number: line.number, forwardedFrom: written.trim() || null })
      }}
    >
      <SubRow
        stacked
        htmlFor="existing-number"
        title="Forwarded number"
        description="Your existing number, if its calls are forwarded here"
      >
        <div className="flex gap-2">
          <Input
            id="existing-number"
            type="tel"
            autoComplete="off"
            placeholder="Optional"
            className="flex-1"
            value={written}
            onChange={(e) => setWritten(e.target.value)}
          />
          <Button
            type="submit"
            variant="outline"
            disabled={isUnchanged || save.isPending}
          >
            {save.isPending ? 'Saving' : 'Save'}
          </Button>
        </div>
      </SubRow>
    </form>
  )
}

function RemoveNumber({ onRemoved }: { onRemoved: () => void }) {
  const qc = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const remove = useMutation({
    mutationFn: () => parseResponse(client.admin['phone-number'].$delete()),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.settings })
      onRemoved()
      toast.success('Number removed')
    },
  })

  return (
    <>
      <Button variant="destructive" onClick={() => setConfirming(true)}>
        Remove number
      </Button>
      {/* Inside the drawer, so Escape closes the confirmation and leaves the drawer. */}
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

export function PhoneNumberDrawer({
  settings,
  open,
  onOpenChange,
}: {
  settings: AppSettings
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const zone = useAgentZone()
  const line = settings.business.phoneNumber
  const { sipAddress } = settings
  const isWaiting = line !== null && !line.lastCallAt
  // Nothing tells the browser that a call has arrived, so it asks while the owner watches.
  useQuery({
    queryKey: keys.settings,
    queryFn: fetchers.settings,
    refetchInterval: open && isWaiting ? CHECK_AGAIN_MS : false,
  })

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle className="tabular-nums">
            {line ? formatPhone(line.number) : 'Phone number'}
          </SheetTitle>
          <SheetDescription role="status">
            {!line
              ? 'Where customers reach your agent'
              : line.lastCallAt
                ? `Connected · Last call ${formatDateTime(line.lastCallAt, zone)}`
                : 'Setup pending · Call the number to finish'}
          </SheetDescription>
        </SheetHeader>

        {!sipAddress ? (
          <p className="text-muted-foreground">
            Phone calls aren't available on this server yet. Ask whoever runs it to turn
            them on.
          </p>
        ) : !line ? (
          <NewNumber />
        ) : (
          <>
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto">
              <SipAddress address={sipAddress} />
              <ExistingNumber line={line} />
            </div>
            <div className="border-t border-border pt-4">
              <RemoveNumber onRemoved={() => onOpenChange(false)} />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
