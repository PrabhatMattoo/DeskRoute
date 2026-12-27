import { useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import type { CallDetail } from '@/lib/api-types'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'
import { keys, fetchers } from '@/lib/queries'
import { useAgentZone } from '@/hooks/useAgentZone'
import { callOutcomeConfig, withoutSummary } from '@/lib/status-config'
import {
  formatCaller,
  formatPhone,
  formatDateTime,
  formatDuration,
} from '@/lib/formatters'
import { AudioPlayer } from './AudioPlayer'

/** A labelled fact in the header strip. */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate font-medium text-foreground tabular-nums">
        {children}
      </dd>
    </div>
  )
}

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mt-8 mb-2 text-base font-semibold tracking-tight text-foreground">
      {children}
    </h2>
  )
}

/** A call is a record with a URL, so it gets a page rather than a drawer. */
export function CallDetailPage() {
  const { id = '' } = useParams()
  const zone = useAgentZone()

  const { data: call, isLoading } = useQuery<CallDetail>({
    queryKey: keys.call(id),
    queryFn: () => fetchers.call(id),
    enabled: !!id,
  })

  const trail = { to: '/calls', parent: 'Calls' }

  if (isLoading || !call) {
    return (
      <PageContainer trail={trail}>
        <Skeleton className="h-7 w-64" />
        <Skeleton className="mt-4 h-16 w-full rounded-xl" />
        <Skeleton className="mt-6 h-14 w-full rounded-xl" />
        <Skeleton className="mt-8 h-52 w-full" />
      </PageContainer>
    )
  }

  const name = call.isTest
    ? 'Your own test'
    : (call.callerName ?? formatCaller(null, call.callerPhone))
  const length = formatDuration(call.startedAt, call.endedAt)

  return (
    <PageContainer trail={{ ...trail, name }}>
      <PageHeader title={name} description={formatDateTime(call.startedAt, zone)} />

      <dl
        data-ground="card"
        className="mb-7 grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-card p-4 shadow-control @md:grid-cols-4"
      >
        <Fact label="Caller">{call.callerName ?? 'Unknown'}</Fact>
        <Fact label="Number">
          {call.callerPhone ? formatPhone(call.callerPhone) : 'No caller ID'}
        </Fact>
        <Fact label="Length">
          {length ?? (call.outcome ? 'Unknown' : 'Still running')}
        </Fact>
        <Fact label="Outcome">
          <StatusBadge value={call.outcome} config={callOutcomeConfig} />
        </Fact>
      </dl>

      <Heading>Summary</Heading>
      <p className="leading-relaxed">{call.summary || withoutSummary(call.outcome)}</p>

      <Heading>Recording</Heading>
      <AudioPlayer callId={id} hasRecording={!!call.recordingKey} />

      <Heading>Transcript</Heading>
      <div className="border-t border-border">
        {call.transcript?.length ? (
          call.transcript.map((entry, i) => (
            <div key={i} className="grid grid-cols-[64px_1fr] gap-4 py-2.5">
              <span className="text-muted-foreground">
                {entry.role === 'user' ? 'Caller' : 'Agent'}
              </span>
              <span
                className={
                  entry.role === 'user'
                    ? 'leading-relaxed text-foreground'
                    : 'leading-relaxed text-secondary-foreground'
                }
              >
                {entry.text}
              </span>
            </div>
          ))
        ) : (
          <p className="py-3 text-muted-foreground">
            No transcript was captured for this call.
          </p>
        )}
      </div>
    </PageContainer>
  )
}
