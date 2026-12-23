import { queryOptions } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import type { EscalationStatus } from '@receptionist/shared'
import { authClient } from './auth-client'
import { client } from './client'
import type { Period } from './types'

export const keys = {
  /* Prefixes, so an invalidation meaning "every period" is written in these keys
     rather than a bare array that stops matching when the shape changes. */
  metricsAll: ['metrics'] as const,
  escalationsAll: ['escalations'] as const,
  metrics: (period: Period) => ['metrics', period] as const,
  escalations: (status: EscalationStatus) => ['escalations', status] as const,
  knowledge: ['knowledge'] as const,
  calls: () => ['calls'] as const,
  call: (id: string) => ['calls', id] as const,
  callRecording: (id: string) => ['calls', id, 'recording'] as const,
  settings: ['settings'] as const,
  appointments: ['appointments'] as const,
}

export const fetchers = {
  metrics: (period: Period) =>
    parseResponse(client.admin.metrics.$get({ query: { period } })),

  escalations: (status: EscalationStatus) =>
    parseResponse(client.admin.escalations.$get({ query: { status } })),

  knowledge: () => parseResponse(client.admin.knowledge.$get()),

  calls: ({ limit, offset }: { limit: number; offset: number }) =>
    parseResponse(
      client.admin.calls.$get({
        query: { limit: String(limit), offset: String(offset) },
      }),
    ),

  call: (id: string) => parseResponse(client.admin.calls[':id'].$get({ param: { id } })),

  callRecording: (id: string) =>
    parseResponse(client.admin.calls[':id'].recording.$get({ param: { id } })),

  settings: () => parseResponse(client.admin.settings.$get()),

  appointments: () => parseResponse(client.admin.appointments.$get()),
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
