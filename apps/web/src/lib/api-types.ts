import type { InferRequestType, InferResponseType } from 'hono/client'
import type { client } from './client'

/** Every shape is inferred from the handlers, so a route change surfaces here. */

export type CallListItem = InferResponseType<typeof client.admin.calls.$get, 200>[number]
export type CallDetail = InferResponseType<
  (typeof client.admin.calls)[':id']['$get'],
  200
>
export type QuestionItem = InferResponseType<
  typeof client.admin.questions.$get,
  200
>[number]
export type AppointmentItem = InferResponseType<
  typeof client.admin.appointments.$get,
  200
>[number]
export type DashboardMetrics = InferResponseType<typeof client.admin.metrics.$get, 200>
export type AppSettings = InferResponseType<typeof client.admin.settings.$get, 200>
export type CalendarStatus = InferResponseType<typeof client.admin.calendar.$get, 200>
export type BookableCalendar = CalendarStatus['calendars'][number]
export type AiIntegrations = InferResponseType<typeof client.admin.integrations.$get, 200>
export type AiProvider = AiIntegrations['providers'][number]['provider']
export type AiJob = AiIntegrations['jobs'][number]['job']
export type AiOptions = InferResponseType<
  (typeof client.admin.integrations.jobs)[':job']['options']['$get'],
  200
>
export type AiVoice = AiOptions['voices'][number]
export type SignInOptions = InferResponseType<(typeof client)['sign-in']['$get'], 200>

export type CallOutcome = NonNullable<CallListItem['outcome']>
export type QuestionStatus = NonNullable<
  InferRequestType<typeof client.admin.questions.$get>['query']['status']
>
export type AppointmentStatus = AppointmentItem['status']

export type Service = AppSettings['business']['services'][number]
export type ServiceDraft = InferRequestType<typeof client.admin.services.$post>['json']
export type AgentProfile = AppSettings['agent']
export type BookingPolicy = AppSettings['business']['bookingPolicy']
export type BusinessHours = AppSettings['business']['businessHours']
export type HoursException = BusinessHours['exceptions'][number]
export type Weekday = keyof BusinessHours['weekly']
export type TimeInterval = BusinessHours['weekly'][Weekday][number]
