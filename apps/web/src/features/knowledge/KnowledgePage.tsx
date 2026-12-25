import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { BookOpen, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { QuestionItem } from '@/lib/api-types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'
import { EmptyState } from '@/layout/EmptyState'
import { keys, fetchers } from '@/lib/queries'
import { client } from '@/lib/client'
import { useAgentZone } from '@/hooks/useAgentZone'
import { formatDate } from '@/lib/formatters'

export function KnowledgePage() {
  const qc = useQueryClient()
  const zone = useAgentZone()
  const [search, setSearch] = useState('')
  const [pendingDelete, setPendingDelete] = useState<QuestionItem | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: keys.questions('answered'),
    queryFn: () => fetchers.questions('answered'),
  })
  const { data: settings } = useQuery({
    queryKey: keys.settings,
    queryFn: fetchers.settings,
  })

  const del = useMutation({
    mutationFn: (id: string) =>
      parseResponse(client.admin.questions[':id'].$delete({ param: { id } })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.questionsAll })
      void qc.invalidateQueries({ queryKey: keys.settings })
      toast.success('Answer deleted')
    },
  })

  const items = useMemo(() => {
    const all = data ?? []
    const term = search.trim().toLowerCase()
    if (!term) return all
    return all.filter(
      (i) =>
        i.question.toLowerCase().includes(term) || i.answer?.toLowerCase().includes(term),
    )
  }, [data, search])

  return (
    <PageContainer className="flex flex-1 flex-col">
      <PageHeader
        title="Knowledge"
        description="What your agent can answer on its own."
      />

      {!isLoading && (
        <div className="mb-5 flex items-center justify-between gap-4">
          <div className="relative w-field-lg">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search answers"
              aria-label="Search answers"
              className="w-full pl-8"
            />
          </div>
          <span className="shrink-0 text-muted-foreground tabular-nums">
            {data?.length} {data?.length === 1 ? 'answer' : 'answers'}
            {settings &&
              `, ${Math.ceil((settings.answers.used / settings.answers.limit) * 100)}% of the space`}
          </span>
        </div>
      )}

      {isLoading ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : (data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No answers yet"
          description="Answer a question in Escalations and it is saved here for every later call."
        />
      ) : items.length === 0 ? (
        <p className="py-2 text-muted-foreground">Nothing matches that.</p>
      ) : (
        <div>
          <div className="grid grid-cols-[minmax(0,1fr)_96px_28px] gap-3 px-2.5 pb-1.5 text-muted-foreground">
            <span>Question and answer</span>
            <span className="text-right">Added</span>
            <span />
          </div>
          <ul className="flex flex-col">
            {items.map((item) => (
              <li
                key={item.id}
                className="group grid grid-cols-[minmax(0,1fr)_96px_28px] items-start gap-3 rounded-lg border-t border-border px-2.5 py-3 hover:bg-hover"
              >
                <div className="min-w-0">
                  <p className="leading-snug font-medium text-foreground">
                    {item.question}
                  </p>
                  <p className="mt-1 leading-relaxed text-muted-foreground">
                    {item.answer}
                  </p>
                </div>
                <span className="text-right text-muted-foreground tabular-nums">
                  {formatDate(item.createdAt, zone)}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setPendingDelete(item)}
                  disabled={del.isPending}
                  aria-label={`Delete the answer to ${item.question}`}
                  className="-mt-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:text-destructive"
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(v) => !v && setPendingDelete(null)}
        title="Delete this answer?"
        description="Your agent stops using the answer, and the next caller who asks is passed to you. Deleting cannot be undone."
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (!pendingDelete) return
          await del.mutateAsync(pendingDelete.id)
        }}
      />
    </PageContainer>
  )
}
