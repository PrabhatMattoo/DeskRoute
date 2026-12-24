import { lazy, Suspense } from 'react'
import { useMutation } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { Mic, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { client } from '@/lib/client'

/* The LiveKit stack is half a megabyte and only needed once a test starts. */
const LiveControl = lazy(() => import('./LiveControl'))

/**
 * Morphs in place rather than opening a modal. Idle it is a button; live it
 * becomes a pill holding the visualiser, and pressing it ends the session.
 */
export function TestAgentControl() {
  const {
    data: sessionData,
    mutate: start,
    reset: stop,
    isPending: loading,
  } = useMutation({
    mutationFn: () => parseResponse(client.admin['test-session'].$post()),
  })

  if (sessionData) {
    return (
      <Suspense
        fallback={
          <Button size="lg" className="w-30" disabled>
            <Loader2 className="animate-spin" />
            Connecting
          </Button>
        }
      >
        <LiveControl sessionData={sessionData} onEnd={stop} />
      </Suspense>
    )
  }

  return (
    <Button size="lg" className="w-30" onClick={() => start()} disabled={loading}>
      {loading ? <Loader2 className="animate-spin" /> : <Mic />}
      {loading ? 'Connecting' : 'Test Agent'}
    </Button>
  )
}
