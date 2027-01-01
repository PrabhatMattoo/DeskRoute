import { AlertTriangle } from 'lucide-react'
import { useRouteError } from 'react-router'
import { Button } from '@/components/ui/button'
import { failureMessage, isRefusal } from '@/lib/request-failure'

export function ErrorPage() {
  const error = useRouteError()

  return (
    <div className="flex min-h-screen flex-1 items-center justify-center px-6">
      <div role="alert" className="flex max-w-md flex-col items-start gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-destructive/10">
          <AlertTriangle className="size-5 text-destructive" strokeWidth={1.75} />
        </div>
        <h1 className="text-base font-semibold text-foreground">
          This page couldn't be opened
        </h1>
        <p className="leading-relaxed text-muted-foreground">
          {failureMessage(
            error,
            "DeskRoute isn't answering, or this page has an internal error. Try again.",
          )}
        </p>
        <div className="mt-1 flex gap-2">
          {!isRefusal(error) && (
            <Button onClick={() => window.location.reload()}>Try again</Button>
          )}
          <Button variant="outline" onClick={() => window.location.assign('/')}>
            Go to Home
          </Button>
        </div>
      </div>
    </div>
  )
}
