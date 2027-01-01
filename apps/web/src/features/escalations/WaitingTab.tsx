import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { AlertCircle } from 'lucide-react'
import type { QuestionItem } from '@/lib/api-types'
import { Button } from '@/components/ui/button'
import { DataList, type Column } from '@/components/ui/data-list'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/layout/EmptyState'
import { keys, fetchers } from '@/lib/queries'
import { useAgentZone } from '@/hooks/useAgentZone'
import { formatCaller, formatTime } from '@/lib/formatters'
import { groupByDay } from '@/lib/group-by-day'
import { SearchBox } from '@/components/ui/search-box'

function columns(zone: string | undefined): Column<QuestionItem>[] {
  return [
    {
      key: 'time',
      header: 'Time',
      width: '76px',
      cell: (e) => (
        <span className="text-muted-foreground tabular-nums">
          {formatTime(e.createdAt, zone)}
        </span>
      ),
    },
    {
      key: 'question',
      header: 'Question',
      width: 'minmax(0,5fr)',
      cell: (e) => e.question,
    },
    {
      key: 'caller',
      header: 'Caller',
      width: 'minmax(0,4fr)',
      hideUnder: 'sm',
      cell: (e) => (
        <span className="truncate text-muted-foreground tabular-nums">
          {formatCaller(e.callerName, e.callerPhone)}
        </span>
      ),
    },
  ]
}

/** What callers asked that the agent could not answer, until the owner does. */
export function WaitingTab() {
  const zone = useAgentZone()
  const [search, setSearch] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: keys.questions('waiting'),
    queryFn: () => fetchers.questions('waiting'),
  })
  const count = data?.length ?? 0

  const groups = useMemo(() => {
    const term = search.trim().toLowerCase()
    const rows = (data ?? []).filter((e) => e.question.toLowerCase().includes(term))
    return groupByDay(rows, zone, (r) => r.createdAt)
  }, [data, search, zone])

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    )
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <SearchBox label="Search questions" value={search} onChange={setSearch} />
        {count > 0 && (
          <Button render={<Link to="/escalations/queue" />} nativeButton={false}>
            Answer the queue ({count})
          </Button>
        )}
      </div>

      {count === 0 ? (
        <EmptyState
          icon={AlertCircle}
          title="Nothing waiting"
          description="What your agent passes on appears here."
        />
      ) : groups.length === 0 ? (
        <p className="py-2 text-muted-foreground">
          No matching questions. Clear the search.
        </p>
      ) : (
        <DataList
          columns={columns(zone)}
          groups={groups}
          rowKey={(e) => e.id}
          href={(e) => `/escalations/queue?id=${e.id}`}
          rowLabel={(e) => e.question}
        />
      )}
    </>
  )
}
