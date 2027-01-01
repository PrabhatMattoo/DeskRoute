import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { SaveBar } from '@/components/ui/save-bar'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Section, Row } from '@/components/ui/settings-list'
import { Textarea } from '@/components/ui/textarea'
import type { AppSettings } from '@/lib/api-types'
import { client } from '@/lib/client'
import { keys } from '@/lib/queries'
import { IndustryField } from './IndustryField'
import { SettingsPage } from './SettingsPage'

/** Every zone the platform knows. The backend validates against the same list. */
const TIMEZONES: string[] = Intl.supportedValuesOf('timeZone')

type Form = Pick<
  AppSettings['business'],
  'name' | 'industry' | 'timezone' | 'description'
>

const FIELDS: { field: keyof Form; name: string }[] = [
  { field: 'name', name: 'business name' },
  { field: 'industry', name: 'kind of business' },
  { field: 'timezone', name: 'timezone' },
  { field: 'description', name: 'description' },
]

export function BusinessPanel({ settings }: { settings: AppSettings }) {
  const qc = useQueryClient()
  const { name, industry, timezone, description } = settings.business
  const saved: Form = { name, industry, timezone, description }
  const [draft, setDraft] = useState<Partial<Form>>({})
  const form = { ...saved, ...draft }
  const edit = (next: Partial<Form>) => setDraft((all) => ({ ...all, ...next }))
  const changed = FIELDS.filter(({ field }) => form[field] !== saved[field])

  const save = useMutation({
    mutationFn: () =>
      parseResponse(client.admin.settings.$patch({ json: { business: form } })),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.settings })
      setDraft({})
      toast.success('Business saved')
    },
  })

  return (
    <SettingsPage title="Business" description="What your agent says about you">
      <Section>
        <Row title="Business name" htmlFor="biz-name">
          <Input
            id="biz-name"
            className="w-field-lg max-w-full"
            value={form.name}
            onChange={(e) => edit({ name: e.target.value })}
          />
        </Row>
        <Row title="Kind of business" htmlFor="industry">
          <IndustryField
            id="industry"
            value={form.industry}
            onChange={(next) => edit({ industry: next })}
          />
        </Row>
        <Row title="Timezone" htmlFor="timezone">
          <Select
            value={form.timezone}
            onValueChange={(next) => next && edit({ timezone: next })}
          >
            <SelectTrigger id="timezone" className="w-field-lg max-w-full">
              <SelectValue placeholder="Pick a timezone" />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {TIMEZONES.map((zone) => (
                <SelectItem key={zone} value={zone}>
                  {zone}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>
        <Row
          title="Description"
          description="What callers may ask about beyond services and hours"
          htmlFor="description"
          stacked
        >
          <Textarea
            id="description"
            value={form.description}
            onChange={(e) => edit({ description: e.target.value })}
            className="min-h-16 resize-none"
          />
        </Row>
      </Section>

      <SaveBar
        changes={changed.map(({ name }) => name)}
        problem={form.name.trim() ? null : 'Enter the name of your business.'}
        saving={save.isPending}
        onSave={() => save.mutate()}
        onDiscard={() => setDraft({})}
      />
    </SettingsPage>
  )
}
