import { createBrowserRouter, redirect, type MiddlewareFunction } from 'react-router'
import { AppLayout } from '@/layout/AppLayout'
import { ErrorPage } from '@/layout/ErrorPage'
import { NotFound } from '@/layout/NotFound'
import { RouteSkeleton } from '@/layout/RouteSkeleton'
import { businessQuery, sessionQuery, signInOptionsQuery } from '@/lib/queries'
import { queryClient } from '@/lib/query-client'

const requireSignIn: MiddlewareFunction = async () => {
  if (!(await queryClient.fetchQuery(sessionQuery))) throw redirect('/sign-in')
}

/** Without a business there is only onboarding, and with one there is no onboarding. */
const requireBusiness: MiddlewareFunction = async ({ request }) => {
  const { onboarded } = await queryClient.fetchQuery(businessQuery)
  const onboarding = new URL(request.url).pathname === '/onboarding'
  if (onboarded === onboarding) throw redirect(onboarded ? '/' : '/onboarding')
}

/** Sign-in and the business are checked here, above every page, and nowhere else. */
export const router = createBrowserRouter([
  {
    ErrorBoundary: ErrorPage,
    HydrateFallback: RouteSkeleton,
    children: [
      {
        path: '/sign-in',
        loader: async () => {
          if (await queryClient.fetchQuery(sessionQuery)) throw redirect('/')
          return queryClient.fetchQuery(signInOptionsQuery)
        },
        lazy: {
          Component: async () =>
            (await import('@/features/sign-in/SignInPage')).SignInPage,
        },
      },
      {
        middleware: [requireSignIn, requireBusiness],
        children: [
          {
            path: '/onboarding',
            lazy: {
              Component: async () =>
                (await import('@/features/onboarding/OnboardingPage')).OnboardingPage,
            },
          },
          {
            Component: AppLayout,
            children: [
              {
                // Inside the layout, so the navigation survives a page that fails.
                ErrorBoundary: ErrorPage,
                children: [
                  {
                    path: '/',
                    lazy: {
                      Component: async () =>
                        (await import('@/features/home/HomePage')).HomePage,
                    },
                  },
                  {
                    path: '/calls/:id',
                    lazy: {
                      Component: async () =>
                        (await import('@/features/calls/CallDetailPage')).CallDetailPage,
                    },
                  },
                  {
                    path: '/escalations',
                    lazy: {
                      Component: async () =>
                        (await import('@/features/escalations/EscalationsPage'))
                          .EscalationsPage,
                    },
                  },
                  {
                    path: '/escalations/queue',
                    lazy: {
                      Component: async () =>
                        (await import('@/features/escalations/QueuePage')).QueuePage,
                    },
                  },
                  {
                    path: '/appointments',
                    lazy: {
                      Component: async () =>
                        (await import('@/features/appointments/AppointmentsPage'))
                          .AppointmentsPage,
                    },
                  },
                  {
                    path: '/integrations',
                    lazy: {
                      Component: async () =>
                        (await import('@/features/integrations/IntegrationsPage'))
                          .IntegrationsPage,
                    },
                  },
                  {
                    path: '/integrations/:id',
                    lazy: {
                      Component: async () =>
                        (await import('@/features/integrations/IntegrationPage'))
                          .IntegrationPage,
                    },
                  },
                  {
                    path: '/calls',
                    lazy: {
                      Component: async () =>
                        (await import('@/features/calls/CallsPage')).CallsPage,
                    },
                  },
                  { path: '/settings', loader: () => redirect('/settings/business') },
                  {
                    path: '/settings/:section',
                    lazy: {
                      Component: async () =>
                        (await import('@/features/settings/SettingsRoute')).SettingsRoute,
                    },
                  },
                  { path: '*', Component: NotFound },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
])
