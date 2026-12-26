import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { authClient } from '@/lib/auth-client'
import { sessionQuery } from '@/lib/queries'
import { Section, Row } from '@/components/ui/settings-list'
import { SaveBar } from './SaveBar'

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
    <div>
      <Section title="Profile">
        <Row title="Name" description="Shown in this dashboard only." htmlFor="name">
          <Input
            id="name"
            className="w-field-md"
            value={name}
            onChange={(e) => setDraft(e.target.value)}
          />
        </Row>
        <Row title="Email" description="The address you sign in with." htmlFor="email">
          <Input
            id="email"
            className="w-field-lg"
            value={session?.user.email ?? ''}
            readOnly
            disabled
          />
        </Row>
      </Section>

      <SaveBar
        changes={name.trim() && name !== saved ? ['name'] : []}
        saving={save.isPending}
        onSave={() => save.mutate()}
        onDiscard={() => setDraft(null)}
      />
    </div>
  )
}
