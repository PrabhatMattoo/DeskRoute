import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Section, SubRow } from '@/components/ui/settings-list'
import { authClient } from '@/lib/auth-client'
import { formMessage } from '@/lib/auth-messages'

const EMPTY = { currentPassword: '', newPassword: '' }

/** Whoever holds the old password loses every device they signed in on. */
export function PasswordSection() {
  const [typed, setTyped] = useState(EMPTY)
  const change = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.changePassword({
        ...typed,
        revokeOtherSessions: true,
      })
      return error && formMessage(error)
    },
    onSuccess: (problem) => {
      if (problem) return
      setTyped(EMPTY)
      toast.success('Password changed')
    },
  })

  const field = (name: keyof typeof EMPTY, autoComplete: string) => (
    <Input
      id={name}
      type="password"
      autoComplete={autoComplete}
      className="w-field-lg max-w-full"
      value={typed[name]}
      aria-invalid={Boolean(change.data)}
      aria-describedby={change.data ? 'password-problem' : undefined}
      onChange={(e) => {
        setTyped({ ...typed, [name]: e.target.value })
        if (change.data) change.reset()
      }}
    />
  )

  return (
    <Section title="Password" lede="A new password signs out every other device.">
      <li className="px-4 pt-1 pb-4">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            change.mutate()
          }}
        >
          <SubRow title="Current password" htmlFor="currentPassword">
            {field('currentPassword', 'current-password')}
          </SubRow>
          <SubRow
            title="New password"
            description="8 characters or more"
            htmlFor="newPassword"
          >
            {field('newPassword', 'new-password')}
          </SubRow>
          <div className="flex items-center justify-end gap-4 pt-1">
            {change.data && (
              <p id="password-problem" role="alert" className="text-destructive">
                {change.data}
              </p>
            )}
            <Button
              type="submit"
              disabled={!typed.currentPassword || !typed.newPassword || change.isPending}
            >
              Change password
            </Button>
          </div>
        </form>
      </li>
    </Section>
  )
}
