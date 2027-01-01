import { useState } from 'react'
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { toast } from 'sonner'
import { SaveBar } from '@/components/ui/save-bar'
import type { AiIntegrations, AiJob, AiProvider } from '@/lib/api-types'
import { client } from '@/lib/client'
import { aiOptionsQuery, keys } from '@/lib/queries'
import { JOB_NAMES, LIVEKIT, LIVEKIT_NAME, PROVIDERS } from './catalog'
import { DisconnectButton } from './DisconnectButton'
import { IntegrationLayout } from './IntegrationLayout'
import { changeOf, JobSection, jobState, type Draft } from './JobSection'
import { KeySection } from './KeySection'

/** "Speech to text and text to speech", for what a provider can do and for what stops. */
function inWords(jobs: AiJob[]) {
  const words = jobs.map((job) => JOB_NAMES[job].toLowerCase())
  const last = words.pop() ?? ''
  const all = words.length ? `${words.join(', ')} and ${last}` : last
  return all.charAt(0).toUpperCase() + all.slice(1)
}

interface ProviderPageProps {
  integrations: AiIntegrations
  /** Null is LiveKit, whose models need no key. */
  provider: AiProvider | null
}

export function ProviderPage({ integrations, provider }: ProviderPageProps) {
  const qc = useQueryClient()
  const [drafts, setDrafts] = useState<Partial<Record<AiJob, Draft>>>({})

  const entry = integrations.providers.find((each) => each.provider === provider)
  const isConnected = provider === null || Boolean(entry?.key)
  const jobs = integrations.jobs.filter(
    ({ providers }) => provider === null || providers.includes(provider),
  )
  const options = useQueries({
    queries: jobs.map(({ job }) => ({
      ...aiOptionsQuery(job, provider),
      enabled: isConnected,
    })),
  })
  const states = jobs.map((job, i) =>
    jobState(job, provider, drafts[job.job] ?? {}, options[i]!),
  )
  const changes = states.flatMap((state) => changeOf(state, provider) ?? [])

  const save = useMutation({
    mutationFn: async () => {
      // One after another, so what a failure leaves unsaved stays on the page.
      for (const { job, choice } of changes) {
        await parseResponse(
          client.admin.integrations.jobs[':job'].$put({ param: { job }, json: choice }),
        )
        await qc.invalidateQueries({ queryKey: keys.integrations })
        setDrafts((all) => ({ ...all, [job]: {} }))
      }
    },
    onSuccess: () => toast.success('Models saved'),
  })
  const disconnect = useMutation({
    mutationFn: (id: AiProvider) =>
      parseResponse(
        client.admin.integrations.keys[':provider'].$delete({ param: { provider: id } }),
      ),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.integrations })
      setDrafts({})
      toast.success(`${entry?.name} disconnected`)
    },
  })

  const inUse = states.filter(({ isSaved }) => isSaved).map(({ job }) => job)
  /** LiveKit takes a job back on its cloud, and nobody does on a server of your own. */
  const fallback = integrations.hasLiveKitInference ? LIVEKIT_NAME : null
  const nameOf = (id: AiProvider | null) =>
    integrations.providers.find((each) => each.provider === id)?.name ?? fallback

  return (
    <IntegrationLayout
      name={entry?.name ?? LIVEKIT_NAME}
      identity={provider ? PROVIDERS[provider] : LIVEKIT}
      usedFor={inWords(states.map(({ job }) => job))}
      status={
        states.some(({ isSaved }) => isSaved) ? 'In use' : entry?.key ? 'Connected' : null
      }
    >
      {entry && <KeySection provider={entry} />}

      {isConnected &&
        states.map((state) => (
          <JobSection
            key={state.job}
            state={state}
            provider={entry?.name ?? LIVEKIT_NAME}
            doneBy={nameOf(state.chosen.provider)}
            fallsBackTo={fallback}
            // LiveKit is what a job goes back to, so it stops only when another one starts.
            isLocked={provider === null && state.isSaved}
            onChange={(draft) => setDrafts((all) => ({ ...all, [state.job]: draft }))}
          />
        ))}

      {provider && isConnected && (
        <DisconnectButton
          verb="Disconnect"
          title={`Disconnect ${entry?.name}?`}
          description={
            inUse.length === 0
              ? 'The key will be deleted.'
              : fallback
                ? `${inWords(inUse)} will go back to ${fallback}. The key will be deleted.`
                : `Your agent can't answer calls until you choose another provider for ${inWords(inUse).toLowerCase()}. The key will be deleted.`
          }
          onConfirm={() => disconnect.mutateAsync(provider)}
        />
      )}

      <SaveBar
        changes={changes.map(({ job }) => JOB_NAMES[job].toLowerCase())}
        saving={save.isPending}
        onSave={() => save.mutate()}
        onDiscard={() => setDrafts({})}
      />
    </IntegrationLayout>
  )
}
