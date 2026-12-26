import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Skeleton } from '@/components/ui/skeleton'
import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'
import type { AiIntegrations, AiProvider } from '@/lib/api-types'
import { calendarQuery, fetchers, keys } from '@/lib/queries'
import { cn } from '@/lib/utils'
import {
  GOOGLE_CALENDAR,
  LIVEKIT,
  LIVEKIT_NAME,
  PHONE_NUMBER,
  PROVIDERS,
  type Identity,
} from './catalog'
import { IntegrationLogo } from './IntegrationLogo'
import { STATUS_COLOUR, type Status } from './status'

interface CardProps {
  to: string
  name: string
  identity: Identity
  status?: Status | null
}

function IntegrationCard({ to, name, identity, status }: CardProps) {
  return (
    <Link
      to={`/integrations/${to}`}
      data-ground="card"
      className="flex flex-col gap-3 rounded-xl bg-card p-4 shadow-control hover:bg-hover @md:min-h-32"
    >
      <span className="flex h-10 items-center gap-3">
        <IntegrationLogo logo={identity.logo} />
        <span className="min-w-0">
          <span className="block truncate font-medium text-foreground">{name}</span>
          {status && <span className={cn('block', STATUS_COLOUR[status])}>{status}</span>}
        </span>
      </span>
      <span className="line-clamp-2 text-muted-foreground">{identity.summary}</span>
    </Link>
  )
}

/** Null is LiveKit, which always works and is only worth a word while it is used. */
function statusOf(
  { jobs, providers }: AiIntegrations,
  provider: AiProvider | null,
): Status | null {
  if (jobs.some(({ chosen }) => chosen.provider === provider)) return 'In use'
  return providers.some((entry) => entry.provider === provider && entry.key)
    ? 'Connected'
    : null
}

/** Everything the agent works with, each once. */
export function IntegrationsPage() {
  const { data: settings } = useQuery({
    queryKey: keys.settings,
    queryFn: fetchers.settings,
  })
  const { data: integrations } = useQuery({
    queryKey: keys.integrations,
    queryFn: fetchers.integrations,
  })
  const { data: calendar } = useQuery(calendarQuery)
  const line = settings?.business.phoneNumber

  return (
    <PageContainer size="form">
      <PageHeader title="Integrations" description="The services your agent works with" />
      {!settings || !integrations ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : (
        <div className="grid gap-3 @md:grid-cols-2 @2xl:grid-cols-3">
          {integrations.hasLiveKitInference && (
            <IntegrationCard
              to="livekit"
              name={LIVEKIT_NAME}
              identity={LIVEKIT}
              status={statusOf(integrations, null)}
            />
          )}
          {integrations.providers.map(({ provider, name }) => (
            <IntegrationCard
              key={provider}
              to={provider}
              name={name}
              identity={PROVIDERS[provider]}
              status={statusOf(integrations, provider)}
            />
          ))}
          <IntegrationCard
            to="google-calendar"
            name="Google Calendar"
            identity={GOOGLE_CALENDAR}
            status={
              calendar?.broken
                ? 'Reconnect'
                : settings.business.calendarChosen
                  ? 'In use'
                  : null
            }
          />
          <IntegrationCard
            to="phone-number"
            name="Phone number"
            identity={PHONE_NUMBER}
            status={line && (line.lastCallAt ? 'In use' : 'Setup pending')}
          />
        </div>
      )}
    </PageContainer>
  )
}
