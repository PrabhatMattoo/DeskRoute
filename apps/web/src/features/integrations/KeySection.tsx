import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { SecretInput } from '@/components/ui/secret-input'
import { Section } from '@/components/ui/settings-list'
import { useAgentZone } from '@/hooks/useAgentZone'
import type { AiIntegrations, AiProvider } from '@/lib/api-types'
import { client } from '@/lib/client'
import { formatDate } from '@/lib/formatters'
import { keys } from '@/lib/queries'
import { failureMessage } from '@/lib/request-failure'
import { PROVIDERS } from './catalog'
import { ExternalLink } from './IntegrationLayout'

const PERMISSIONS: Partial<Record<AiProvider, string>> = {
  elevenlabs: 'Needs access to Text to Speech, Speech to Text, Voices and Models',
}

interface KeySectionProps {
  provider: AiIntegrations['providers'][number]
}

/** The key, as dots and its last four once it is saved. The page never holds the rest. */
export function KeySection({
  provider: { provider, name, key: saved },
}: KeySectionProps) {
  const qc = useQueryClient()
  const zone = useAgentZone()
  const [typed, setTyped] = useState('')
  const [isReplacing, setIsReplacing] = useState(false)

  const connect = useMutation({
    meta: { showsFailure: true },
    mutationFn: () =>
      parseResponse(
        client.admin.integrations.keys[':provider'].$put({
          param: { provider },
          json: { key: typed },
        }),
      ),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.integrations })
      stop()
      if (saved) toast.success('Key replaced')
      else
        toast.success(`${name} connected`, {
          description: `Turn on what ${name} should do.`,
        })
    },
  })
  const stop = () => {
    setTyped('')
    setIsReplacing(false)
    connect.reset()
  }

  return (
    <Section
      title="API key"
      action={<ExternalLink href={PROVIDERS[provider].keyUrl}>Get a key</ExternalLink>}
    >
      <li className="flex min-h-16 flex-col justify-center gap-1.5 p-4">
        {saved && !isReplacing ? (
          <div className="flex items-center justify-between gap-4">
            <div>
              <p aria-label={`Ends in ${saved.lastFour}`} className="font-mono">
                ••••••••••••{saved.lastFour}
              </p>
              <p className="mt-0.5 text-muted-foreground">
                Saved {formatDate(saved.savedAt, zone)}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Replace the key"
              onClick={() => setIsReplacing(true)}
            >
              <Pencil />
            </Button>
          </div>
        ) : (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              connect.mutate()
            }}
          >
            <SecretInput
              aria-label={`${name} API key`}
              className="min-w-0 flex-1"
              placeholder={`Paste your ${name} key`}
              value={typed}
              aria-invalid={connect.isError}
              aria-describedby={connect.isError ? 'api-key-problem' : undefined}
              onChange={(e) => {
                setTyped(e.target.value)
                if (connect.isError) connect.reset()
              }}
            />
            {saved && (
              <Button variant="outline" onClick={stop}>
                Cancel
              </Button>
            )}
            <Button type="submit" disabled={!typed.trim() || connect.isPending}>
              {connect.isPending ? 'Checking' : saved ? 'Save' : 'Connect'}
            </Button>
          </form>
        )}
        {connect.isError ? (
          <p id="api-key-problem" role="alert" className="text-destructive">
            {failureMessage(connect.error)}
          </p>
        ) : (
          (!saved || isReplacing) &&
          PERMISSIONS[provider] && (
            <p className="text-muted-foreground">{PERMISSIONS[provider]}</p>
          )
        )}
      </li>
    </Section>
  )
}
