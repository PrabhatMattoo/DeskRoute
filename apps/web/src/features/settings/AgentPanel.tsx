import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { client } from '@/lib/client'
import { keys } from '@/lib/queries'
import type { AgentProfile, AppSettings } from '@/lib/api-types'
import { Section, Row } from '@/components/ui/settings-list'
import { SaveBar } from '@/components/ui/save-bar'
import { SettingsPage } from './SettingsPage'
import { useServerSeed } from './useServerSeed'

interface Phrase {
  field: keyof AgentProfile
  title: string
}

const PHRASES: Phrase[] = [
  {
    field: 'greeting',
    title: 'Greeting',
  },
  {
    field: 'farewell',
    title: 'Goodbye',
  },
  {
    field: 'fallback',
    title: "When your agent can't answer",
  },
]

export function AgentPanel({ settings }: { settings: AppSettings }) {
  const qc = useQueryClient()
  const [form, setForm] = useState<AgentProfile>(settings.agent)
  const [recordCalls, setRecordCalls] = useState(settings.business.recordCalls)

  const changes = useMemo(() => {
    const out: string[] = []
    if (form.name !== settings.agent.name) out.push('agent name')
    const phrases = PHRASES.filter(
      (p) => form[p.field] !== settings.agent[p.field],
    ).length
    if (phrases > 0) out.push(`${phrases} ${phrases === 1 ? 'phrase' : 'phrases'}`)
    return out
  }, [form, settings.agent])

  /* The recording switch invalidates this query, so a background refetch must
     not re-seed and discard an unsaved phrase. */
  const expectReseed = useServerSeed(settings, changes.length > 0, () => {
    setForm(settings.agent)
    setRecordCalls(settings.business.recordCalls)
  })

  const save = useMutation({
    mutationFn: () =>
      parseResponse(client.admin.settings.$patch({ json: { agent: form } })),
    onSuccess: async () => {
      expectReseed()
      await qc.invalidateQueries({ queryKey: keys.settings })
      toast.success('Agent saved')
    },
  })

  /* A single boolean, valid on its own, so it commits when it moves. */
  const saveRecording = useMutation({
    mutationFn: (next: boolean) =>
      parseResponse(
        client.admin.settings.$patch({ json: { business: { recordCalls: next } } }),
      ),
    onSuccess: (_data, next) => {
      void qc.invalidateQueries({ queryKey: keys.settings })
      toast.success(next ? 'Recording turned on' : 'Recording turned off')
    },
    onError: (_err, next) => setRecordCalls(!next),
  })

  return (
    <SettingsPage title="Agent" description="Who answers, and what they say">
      <Section
        title="Before your greeting"
        lede="Your agent says this first on every call. The words can't be changed."
      >
        <li className="p-4">
          <p className="leading-relaxed text-foreground">
            &ldquo;{settings.disclosure}&rdquo;
          </p>
        </li>
      </Section>

      <Section title="Your agent">
        <Row title="Name" htmlFor="agent-name">
          <Input
            id="agent-name"
            className="w-field-lg max-w-full"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
        </Row>
        <Row
          title="Record calls"
          description={
            settings.business.storageConfigured
              ? 'Callers hear that the call is recorded'
              : "Needs S3 storage in the server's settings"
          }
        >
          <Switch
            checked={settings.business.storageConfigured && recordCalls}
            onCheckedChange={(next) => {
              setRecordCalls(next)
              saveRecording.mutate(next)
            }}
            disabled={!settings.business.storageConfigured || saveRecording.isPending}
            aria-label="Record calls"
          />
        </Row>
      </Section>

      <Section title="What your agent says">
        {PHRASES.map(({ field, title }) => (
          <Row key={field} title={title} htmlFor={`agent-${field}`} stacked>
            <Textarea
              id={`agent-${field}`}
              value={form[field]}
              onChange={(e) => setForm((f) => ({ ...f, [field]: e.target.value }))}
              className="min-h-[3lh] resize-none"
            />
          </Row>
        ))}
      </Section>

      <SaveBar
        changes={changes}
        saving={save.isPending}
        onSave={() => save.mutate()}
        onDiscard={() => setForm(settings.agent)}
      />
    </SettingsPage>
  )
}
