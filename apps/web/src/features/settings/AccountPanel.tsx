import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { authClient } from '@/lib/auth-client'
import { sessionQuery } from '@/lib/queries'
import { Section, Row } from '@/components/ui/settings-list'
import { SaveBar } from '@/components/ui/save-bar'
import { PasswordSection } from './PasswordSection'
import { SettingsPage } from './SettingsPage'

export function AccountPanel() {
  const qc = useQueryClient()
  const { data: session } = useQuery(sessionQuery)
  const saved = session?.user.name ?? ''
  const [draft, setDraft] = useState<string | null>(null)
  const name = draft ?? saved

  const save = useMutation({
    mutationFn: () => authClient.updateUser({ name: name.trim() }, { throw: true }),
    onSuccess: async () => {
      await qc.invalidateQueries(sessionQuery)
      setDraft(null)
      toast.success('Name saved')
    },
  })

  return (
    <SettingsPage title="Account" description="Your name and sign-in">
      <Section>
        <Row title="Name" htmlFor="name">
          <Input
            id="name"
            className="w-field-lg max-w-full"
            value={name}
            onChange={(e) => setDraft(e.target.value)}
          />
        </Row>
        <Row title="Email" htmlFor="email">
          <Input
            id="email"
            className="w-field-lg max-w-full"
            value={session?.user.email ?? ''}
            readOnly
            disabled
          />
        </Row>
      </Section>

      <PasswordSection />

      <SaveBar
        changes={name !== saved ? ['name'] : []}
        problem={name.trim() ? null : 'Enter your name.'}
        saving={save.isPending}
        onSave={() => save.mutate()}
        onDiscard={() => setDraft(null)}
      />
    </SettingsPage>
  )
}
