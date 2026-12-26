import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { NotFound } from '@/layout/NotFound'
import { RouteSkeleton } from '@/layout/RouteSkeleton'
import { fetchers, keys } from '@/lib/queries'
import { AccountPanel } from './AccountPanel'
import { AgentPanel } from './AgentPanel'
import { BusinessPanel } from './BusinessPanel'
import { HoursPanel } from './HoursPanel'
import { ServicesPanel } from './ServicesPanel'

/** One part of Settings, by the last part of its address. */
export function SettingsRoute() {
  const { section } = useParams()
  const { data: settings } = useQuery({
    queryKey: keys.settings,
    queryFn: fetchers.settings,
  })
  if (!settings) return <RouteSkeleton />

  switch (section) {
    case 'business':
      return <BusinessPanel settings={settings} />
    case 'services':
      return <ServicesPanel settings={settings} />
    case 'hours':
      return <HoursPanel settings={settings} />
    case 'agent':
      return <AgentPanel settings={settings} />
    case 'account':
      return <AccountPanel />
    default:
      return <NotFound />
  }
}
