import { useQueries, useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'
import { Skeleton } from '@/components/ui/skeleton'
import { calendarQuery, keys, fetchers } from '@/lib/queries'
import { usePageReady } from '@/hooks/usePageData'
import { formatPhone } from '@/lib/formatters'
import type { Period } from '@/lib/types'
import { CallStats } from './CallStats'
import { CallsTable } from '@/features/calls/CallsTable'
import { TestAgentControl } from './TestAgentControl'
import { SetupChecklist, SetupBanner } from './SetupChecklist'
import { setupItems } from './setup-items'

/** About a day's worth, since Calls holds the rest. */
const RECENT_CALLS = 8

function isPeriod(v: string | null): v is Period {
  return v === 'today' || v === '7d' || v === '30d'
}

function HomeSkeleton() {
  return (
    <>
      <Skeleton className="h-7 w-56" />
      <Skeleton className="mt-2 h-6 w-80" />
      <Skeleton className="mt-7 h-7 w-96" />
      <div className="mt-8 flex flex-col gap-2">
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    </>
  )
}

/** Settings and metrics are fetched together, so the page paints once rather than in stages. */
export function HomePage() {
  const [params] = useSearchParams()
  const raw = params.get('period')
  const period: Period = isPeriod(raw) ? raw : '30d'

  const [settings, metrics] = useQueries({
    queries: [
      { queryKey: keys.settings, queryFn: fetchers.settings },
      { queryKey: keys.metrics(period), queryFn: () => fetchers.metrics(period) },
    ],
  })

  const { data: calendar } = useQuery(calendarQuery)

  const { ready, showSkeleton } = usePageReady(settings.isPending || metrics.isPending)

  if (!ready) {
    return <PageContainer>{showSkeleton ? <HomeSkeleton /> : null}</PageContainer>
  }

  const s = settings.data!
  const m = metrics.data!
  const items = setupItems(s, calendar)
  const outstanding = items.some((i) => !i.done)
  // An agent with no calls at all, ever — not a filtered view that happens to be
  // empty, which the period pills can produce on any day.
  const neverCalled = m.totalCalls === 0 && period === '30d'

  return (
    <PageContainer>
      <PageHeader
        title={s.business.name}
        actions={<TestAgentControl />}
        description={
          <>
            {s.business.industry}
            {s.business.phoneNumber?.lastCallAt && (
              <>
                {' · '}
                {s.agent.name || 'Your agent'} is answering{' '}
                <span className="text-secondary-foreground tabular-nums">
                  {formatPhone(s.business.phoneNumber.number)}
                </span>
              </>
            )}
          </>
        }
      />

      {neverCalled ? (
        outstanding && <SetupChecklist items={items} />
      ) : (
        <>
          <CallStats period={period} metrics={m} agentName={s.agent.name} />
          <SetupBanner items={items} />
        </>
      )}

      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-base font-semibold tracking-tight text-foreground">
          Recent calls
        </h2>
        <Button variant="ghost" render={<Link to="/calls" />} nativeButton={false}>
          All calls
        </Button>
      </div>
      <CallsTable
        latest={RECENT_CALLS}
        empty={
          <p className="py-2 text-muted-foreground">
            No calls yet. Press Test Agent, and the first one lands here.
          </p>
        }
      />
    </PageContainer>
  )
}
