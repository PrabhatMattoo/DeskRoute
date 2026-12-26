import { queryOptions } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import type { AiJob, AiProvider, CallOutcome, QuestionStatus } from './api-types'
import { authClient } from './auth-client'
import { client } from './client'
import type { Period } from './types'

export const keys = {
  /* Prefixes, so an invalidation meaning "every period" is written in these keys
     rather than a bare array that stops matching when the shape changes. */
  metricsAll: ['metrics'] as const,
  questionsAll: ['questions'] as const,
  metrics: (period: Period) => ['metrics', period] as const,
  questions: (status: QuestionStatus) => ['questions', status] as const,
  calls: () => ['calls'] as const,
  call: (id: string) => ['calls', id] as const,
  callRecording: (id: string) => ['calls', id, 'recording'] as const,
  settings: ['settings'] as const,
  appointments: ['appointments'] as const,
  integrations: ['integrations'] as const,
}

export const fetchers = {
  metrics: (period: Period) =>
    parseResponse(client.admin.metrics.$get({ query: { period } })),

  questions: (status: QuestionStatus) =>
    parseResponse(client.admin.questions.$get({ query: { status } })),

  calls: ({
    limit,
    offset,
    ...filters
  }: {
    limit: number
    offset: number
    search?: string | undefined
    outcome?: CallOutcome | undefined
    period?: Period | undefined
  }) =>
    parseResponse(
      client.admin.calls.$get({
        query: { limit: String(limit), offset: String(offset), ...filters },
      }),
    ),

  call: (id: string) => parseResponse(client.admin.calls[':id'].$get({ param: { id } })),

  callRecording: (id: string) =>
    parseResponse(client.admin.calls[':id'].recording.$get({ param: { id } })),

  settings: () => parseResponse(client.admin.settings.$get()),

  appointments: () => parseResponse(client.admin.appointments.$get()),

  integrations: () => parseResponse(client.admin.integrations.$get()),
}

/** Who is signed in, or null. */
export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: () => authClient.getSession({ fetchOptions: { throw: true } }),
})

/** Whether the person signed in has a business. It changes once, when onboarding ends. */
export const businessQuery = queryOptions({
  queryKey: ['business'],
  queryFn: () => parseResponse(client.onboarding.session.$get()),
  staleTime: Infinity,
})

export const signInOptionsQuery = queryOptions({
  queryKey: ['sign-in-options'],
  queryFn: () => parseResponse(client['sign-in'].$get()),
})

/** Asked of Google each time, and a Google outage must not take a whole page down. */
export const calendarQuery = queryOptions({
  queryKey: ['calendar'],
  queryFn: () => parseResponse(client.admin.calendar.$get()),
  staleTime: 0,
  throwOnError: false,
})

/** What a provider has for a job, with its saved key. Null is LiveKit. */
export const aiOptionsQuery = (job: AiJob, provider: AiProvider | null) =>
  queryOptions({
    queryKey: ['integrations', 'options', job, provider],
    queryFn: () =>
      parseResponse(
        client.admin.integrations.jobs[':job'].options.$get({
          param: { job },
          query: provider ? { provider } : {},
        }),
      ),
    throwOnError: false,
  })
