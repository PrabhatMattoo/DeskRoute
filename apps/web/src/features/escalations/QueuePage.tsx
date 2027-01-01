import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { ChevronLeft, ChevronRight, Inbox } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'
import { EmptyState } from '@/layout/EmptyState'
import { client } from '@/lib/client'
import { keys, fetchers } from '@/lib/queries'
import { useAgentZone } from '@/hooks/useAgentZone'
import { formatCaller, formatDateTime } from '@/lib/formatters'
import { useRefreshQuestions } from './useRefreshQuestions'

const TRAIL = { to: '/escalations', parent: 'Escalations', name: 'Answer the queue' }

/** One question at a time, with a way through the ones still waiting. */
export function QueuePage() {
  const refresh = useRefreshQuestions()
  const zone = useAgentZone()
  const [params, setParams] = useSearchParams()
  /** By question, so that one skipped halfway keeps what was typed. */
  const [answers, setAnswers] = useState<Record<string, string>>({})

  const waiting = useQuery({
    queryKey: keys.questions('waiting'),
    queryFn: () => fetchers.questions('waiting'),
  })

  const queue = waiting.data ?? []
  const requestedId = params.get('id')
  // An id that is no longer waiting, as an old link holds, opens the first one that is.
  const index = Math.max(
    queue.findIndex((e) => e.id === requestedId),
    0,
  )
  const current = queue[index]

  const answer = (current && answers[current.id]) ?? ''

  function goTo(next: number) {
    const target = queue[next]
    if (!target) return
    const p = new URLSearchParams(params)
    p.set('id', target.id)
    setParams(p, { replace: true })
  }

  const resolve = useMutation({
    mutationFn: (text: string) =>
      parseResponse(
        client.admin.questions[':id'].resolve.$post({
          param: { id: current!.id },
          json: { answer: text },
        }),
      ),
    onSuccess: () => {
      const next = queue[index + 1]
      const p = new URLSearchParams(params)
      if (next) p.set('id', next.id)
      else p.delete('id')
      setParams(p, { replace: true })
      toast.success('Answer saved')
    },
    // A refusal too, since it can mean another tab has answered the question.
    onSettled: refresh,
  })

  if (waiting.isLoading) {
    return (
      <PageContainer size="form" trail={TRAIL}>
        <Skeleton className="h-8 w-96" />
        <Skeleton className="mt-6 h-28 w-full" />
      </PageContainer>
    )
  }

  if (!current) {
    return (
      <PageContainer className="flex flex-1 flex-col" trail={TRAIL}>
        <EmptyState
          icon={Inbox}
          title="Nothing waiting"
          description="What your agent passes on appears here."
          action={
            <Button
              variant="outline"
              render={<Link to="/escalations?tab=answered" />}
              nativeButton={false}
            >
              See your answers
            </Button>
          }
        />
      </PageContainer>
    )
  }

  return (
    <PageContainer size="form" trail={TRAIL}>
      <PageHeader
        title={TRAIL.name}
        actions={
          <div className="flex items-center gap-2">
            <span className="mr-1 text-muted-foreground tabular-nums">
              {index + 1} of {queue.length}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous question"
              disabled={index === 0}
              onClick={() => goTo(index - 1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next question"
              disabled={index >= queue.length - 1}
              onClick={() => goTo(index + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
        }
      />

      <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground tabular-nums">
        <span>{formatDateTime(current.createdAt, zone)}</span>
        <span aria-hidden="true">·</span>
        <span>{formatCaller(current.callerName, current.callerPhone)}</span>
        {current.callId && (
          <>
            <span aria-hidden="true">·</span>
            <Link
              to={`/calls/${current.callId}`}
              className="text-primary hover:underline"
            >
              Open the call
            </Link>
          </>
        )}
      </p>

      <h2 className="mt-2.5 text-lg leading-tight font-semibold tracking-tight text-foreground">
        {current.question}
      </h2>

      <div className="mt-7">
        <label htmlFor="answer" className="block font-medium text-foreground">
          Your answer
        </label>
        <Textarea
          id="answer"
          value={answer}
          onChange={(e) => setAnswers({ ...answers, [current.id]: e.target.value })}
          className="mt-2 min-h-28 resize-none"
        />
        <div className="mt-3.5 flex items-center gap-3">
          <Button
            onClick={() => resolve.mutate(answer)}
            disabled={!answer.trim() || resolve.isPending}
          >
            {resolve.isPending ? 'Saving' : 'Save and next'}
          </Button>
          <Button
            variant="outline"
            onClick={() => goTo(index + 1)}
            disabled={index >= queue.length - 1}
          >
            Skip
          </Button>
        </div>
      </div>
    </PageContainer>
  )
}
