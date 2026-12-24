import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useLoaderData, useNavigate, useSearchParams } from 'react-router'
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

/** The first person on a new install signs up, and everyone after that signs in. */
export function SignInPage() {
  const { registrationOpen, googleConfigured } = useLoaderData<SignInOptions>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [params] = useSearchParams()
  const [message, setMessage] = useState(() =>
    params.has('error') ? authMessage(params.get('error')) : null,
  )

  const signIn = useMutation({
    mutationFn: async (form: FormData) => {
      const text = (name: string) => {
        const value = form.get(name)
        return typeof value === 'string' ? value : ''
      }
      const credentials = { email: text('email'), password: text('password') }
      const { error } = registrationOpen
        ? await authClient.signUp.email({ ...credentials, name: text('name') })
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

  const openGoogle = useMutation({
    mutationFn: () =>
      authClient.signIn.social({
        provider: 'google',
        callbackURL: '/',
        errorCallbackURL: '/sign-in',
        fetchOptions: { throw: true },
      }),
  })

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="flex w-full max-w-sm flex-col gap-5">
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

        {googleConfigured && (
          <Button
            variant="outline"
            size="lg"
            disabled={openGoogle.isPending || openGoogle.isSuccess}
            onClick={() => openGoogle.mutate()}
          >
            Continue with Google
          </Button>
        )}
      </div>
    </main>
  )
}
