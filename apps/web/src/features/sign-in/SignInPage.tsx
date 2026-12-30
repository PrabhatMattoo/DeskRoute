import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useLoaderData, useLocation, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { authClient } from '@/lib/auth-client'
import type { SignInOptions } from '@/lib/api-types'
import { authMessage, TOO_MANY_TRIES } from '@/lib/auth-messages'

function Field({
  id,
  label,
  ...input
}: { id: string; label: string } & React.ComponentProps<'input'>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium text-foreground">
        {label}
      </label>
      <Input id={id} name={id} required className="w-full" {...input} />
    </div>
  )
}

function Centred({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="flex w-full max-w-sm flex-col gap-5">{children}</div>
    </main>
  )
}

/** Nobody has signed up yet, and this visitor may be anyone. */
function SetupLinkNeeded() {
  return (
    <Centred>
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Open your setup link
        </h1>
        <p className="mt-1 text-muted-foreground">
          This DeskRoute has no owner yet. The setup link creates the first account, and
          the server prints it when it starts.
        </p>
      </div>
    </Centred>
  )
}

/** The first person on a new install signs up, and everyone after that signs in. */
export function SignInPage() {
  const { registrationOpen } = useLoaderData<SignInOptions>()
  const setupToken = new URLSearchParams(useLocation().hash.slice(1)).get('setup')
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [message, setMessage] = useState<string | null>(null)

  const signIn = useMutation({
    mutationFn: async (form: FormData) => {
      const text = (name: string) => {
        const value = form.get(name)
        return typeof value === 'string' ? value : ''
      }
      const credentials = { email: text('email'), password: text('password') }
      const { error } = registrationOpen
        ? await authClient.signUp.email(
            { ...credentials, name: text('name') },
            { headers: { 'X-Setup-Token': setupToken ?? '' } },
          )
        : await authClient.signIn.email(credentials)
      return error
    },
    onSuccess: async (error) => {
      if (error) {
        setMessage(error.status === 429 ? TOO_MANY_TRIES : authMessage(error.code))
        return
      }
      queryClient.clear()
      await navigate('/')
    },
  })

  if (registrationOpen && !setupToken) return <SetupLinkNeeded />

  return (
    <Centred>
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {registrationOpen ? 'Create your account' : 'Sign in to DeskRoute'}
        </h1>
        {registrationOpen && (
          <p className="mt-1 text-muted-foreground">
            You're the first person here, so this account owns this DeskRoute.
          </p>
        )}
      </div>

      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          setMessage(null)
          signIn.mutate(new FormData(event.currentTarget))
        }}
      >
        {registrationOpen && <Field id="name" label="Your name" autoComplete="name" />}
        <Field id="email" label="Email" type="email" autoComplete="email" />
        <Field
          id="password"
          label="Password"
          type="password"
          autoComplete={registrationOpen ? 'new-password' : 'current-password'}
        />
        {message && (
          <p role="alert" className="text-destructive">
            {message}
          </p>
        )}
        <Button type="submit" size="lg" disabled={signIn.isPending}>
          {registrationOpen ? 'Create account' : 'Sign in'}
        </Button>
      </form>
    </Centred>
  )
}
