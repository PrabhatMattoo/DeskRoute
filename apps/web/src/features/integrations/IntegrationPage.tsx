import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { Skeleton } from '@/components/ui/skeleton'
import { NotFound } from '@/layout/NotFound'
import { PageContainer } from '@/layout/PageContainer'
import { fetchers, keys } from '@/lib/queries'
import { GoogleCalendarPage } from './GoogleCalendarPage'
import { PhoneNumberPage } from './PhoneNumberPage'
import { ProviderPage } from './ProviderPage'

const CHECK_AGAIN_MS = 3000

/** One integration, by the last part of its address. */
export function IntegrationPage() {
  const { id } = useParams()
  const { data: settings } = useQuery({
    queryKey: keys.settings,
    queryFn: fetchers.settings,
    // Nothing tells the browser that a call has arrived, so it asks while the owner watches.
    refetchInterval: ({ state }) => {
      const line = state.data?.business.phoneNumber
      return id === 'phone-number' && line && !line.lastCallAt ? CHECK_AGAIN_MS : false
    },
  })
  const { data: integrations } = useQuery({
    queryKey: keys.integrations,
    queryFn: fetchers.integrations,
  })

  if (!settings || !integrations) {
    return (
      <PageContainer size="form" trail={{ to: '/integrations', parent: 'Integrations' }}>
        <Skeleton className="h-12 w-72" />
        <Skeleton className="mt-6 h-64 w-full rounded-xl" />
      </PageContainer>
    )
  }
  if (id === 'google-calendar') return <GoogleCalendarPage />
  if (id === 'phone-number') return <PhoneNumberPage settings={settings} />
  if (id === 'livekit' && integrations.hasLiveKitInference) {
    return <ProviderPage key={id} integrations={integrations} provider={null} />
  }
  const entry = integrations.providers.find(({ provider }) => provider === id)
  if (!entry) return <NotFound />
  return <ProviderPage key={id} integrations={integrations} provider={entry.provider} />
}
