import { useEffect, useMemo, useRef } from 'react'
import {
  RoomAudioRenderer,
  useAgent,
  BarVisualizer,
  useSession,
  SessionProvider,
} from '@livekit/components-react'
import { RoomEvent, TokenSource } from 'livekit-client'
import { Loader2, PhoneOff } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'

export interface TestSessionData {
  serverUrl: string
  token: string
  roomName: string
}

/** The names that browsers give a microphone that is refused, and one that isn't there. */
function startProblem(err: unknown): string {
  const name = err instanceof Error ? err.name : ''
  if (name === 'NotAllowedError')
    return 'The browser blocked the microphone. Allow the microphone for this page and test again.'
  if (name === 'NotFoundError')
    return 'No microphone was found. Connect a microphone and test again.'
  return "The test call couldn't connect. Try again."
}

function LivePill({ onEnd }: { onEnd: () => void }) {
  const agent = useAgent()
  return (
    <Button onClick={onEnd} size="lg" className="w-30 gap-3" aria-label="End the test">
      {agent.microphoneTrack ? (
        <BarVisualizer
          state={agent.state}
          track={agent.microphoneTrack}
          barCount={5}
          options={{ minHeight: 50, maxHeight: 100 }}
          className="test-agent-viz h-6"
        />
      ) : (
        <Loader2 className="animate-spin" />
      )}
      <PhoneOff />
    </Button>
  )
}

export default function LiveControl({
  sessionData,
  onEnd,
}: {
  sessionData: TestSessionData
  onEnd: () => void
}) {
  const tokenSource = useMemo(
    () =>
      TokenSource.literal({
        serverUrl: sessionData.serverUrl,
        participantToken: sessionData.token,
      }),
    [sessionData],
  )

  const session = useSession(tokenSource, { agentName: 'receptionist' })
  const teardownRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hasLeftRef = useRef(false)

  useEffect(() => {
    /* Teardown is deferred a tick so StrictMode's throwaway unmount and remount
       cancels it rather than killing a live connection. */
    if (teardownRef.current) {
      clearTimeout(teardownRef.current)
      teardownRef.current = undefined
    } else {
      session.start().catch((err: unknown) => {
        // Ending a test that is still connecting fails it too.
        if (hasLeftRef.current) return
        toast.error(startProblem(err))
        onEnd()
      })
    }
    hasLeftRef.current = false
    return () => {
      hasLeftRef.current = true
      teardownRef.current = setTimeout(() => {
        void session.end()
        teardownRef.current = undefined
      }, 0)
    }
  }, [session, onEnd])

  // The agent hangs up by closing the room.
  const { room } = session
  useEffect(() => {
    room.on(RoomEvent.Disconnected, onEnd)
    return () => void room.off(RoomEvent.Disconnected, onEnd)
  }, [room, onEnd])

  return (
    <SessionProvider session={session}>
      <RoomAudioRenderer />
      <LivePill onEnd={onEnd} />
    </SessionProvider>
  )
}
