import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BookOpen } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/layout/EmptyState'
import { keys, fetchers } from '@/lib/queries'
import { useAgentZone } from '@/hooks/useAgentZone'
import { useRecordDraft } from '@/hooks/useRecordDraft'
import { formatDate } from '@/lib/formatters'
import { AnswerDrawer, type AnswerDraft } from './AnswerDrawer'
import { SearchBox } from '@/components/ui/search-box'

/** What the owner has answered, which the agent uses on every later call. */
export function AnsweredTab() {
  const zone = useAgentZone()
  const [search, setSearch] = useState('')
  const record = useRecordDraft<AnswerDraft>()

  const { data, isLoading } = useQuery({
    queryKey: keys.questions('answered'),
    queryFn: () => fetchers.questions('answered'),
  })
  const count = data?.length ?? 0

  const items = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (data ?? []).filter(
      (i) =>
        i.question.toLowerCase().includes(term) || i.answer?.toLowerCase().includes(term),
    )
  }, [data, search])

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    )
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <SearchBox label="Search answers" value={search} onChange={setSearch} />
        <span className="text-muted-foreground tabular-nums">
          {count} {count === 1 ? 'answer' : 'answers'}
        </span>
      </div>

      {count === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No answers yet"
          description="Answer a waiting question. Your agent uses the answer on every later call."
        />
      ) : items.length === 0 ? (
        <p className="py-2 text-muted-foreground">
          No matching answers. Clear the search.
        </p>
      ) : (
        <div>
          <div className="flex justify-between gap-5 px-2.5 pb-1.5 text-muted-foreground">
            <span>Question and answer</span>
            <span>Asked</span>
          </div>
          <ul className="flex flex-col">
            {items.map(({ id, question, answer, createdAt }) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => record.edit({ id, question, answer: answer ?? '' })}
                  className="flex w-full items-start justify-between gap-5 rounded-lg border-t border-border px-2.5 py-3 text-left hover:bg-hover active:bg-active"
                >
                  <span className="min-w-0">
                    <span className="block leading-snug font-medium text-foreground">
                      {question}
                    </span>
                    <span className="mt-1 block leading-relaxed text-muted-foreground">
                      {answer}
                    </span>
                  </span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {formatDate(createdAt, zone)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <AnswerDrawer record={record} />
    </>
  )
}
