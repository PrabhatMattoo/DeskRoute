import { Link } from 'react-router'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { SetupItem } from './setup-items'

/**
 * The checklist as the page, for an agent with no calls yet. Only the next
 * unfinished item carries the accent, and done is ink and a strike, never green.
 */
export function SetupChecklist({ items }: { items: SetupItem[] }) {
  const next = items.find((i) => !i.done)

  return (
    <section className="mb-8">
      <div className="mb-3">
        <h2 className="text-base font-semibold tracking-tight text-foreground">
          Get your agent ready
        </h2>
        <p className="mt-0.5 max-w-[62ch] text-muted-foreground">
          {items.some(({ id }) => id === 'models')
            ? "Your agent can't answer calls until an AI provider is connected."
            : 'Booking needs your services, your opening hours and a calendar.'}
        </p>
      </div>

      <ul data-ground="card" className="rounded-xl bg-card shadow-control">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-center justify-between gap-5 mx-4 border-t border-border py-4 first:border-t-0"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">
                {item.done ? (
                  <Check className="size-4 text-foreground" strokeWidth={2} />
                ) : (
                  <span className="size-3.5 rounded-full border border-input" />
                )}
              </span>
              <div className="min-w-0">
                <p
                  className={
                    item.done
                      ? 'font-medium text-muted-foreground line-through'
                      : 'font-medium text-foreground'
                  }
                >
                  {item.title}
                </p>
                <p className="max-w-[62ch] text-muted-foreground">{item.description}</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              {item.done ? (
                <span className="text-muted-foreground">Done</span>
              ) : (
                <>
                  <span className="tabular-nums text-muted-foreground">
                    {item.minutes}
                  </span>
                  <Button
                    size="sm"
                    variant={item.id === next?.id ? 'default' : 'outline'}
                    render={<Link to={item.to} />}
                    nativeButton={false}
                  >
                    {item.action}
                  </Button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One line once calls arrive, until every step is done. */
export function SetupBanner({ items }: { items: SetupItem[] }) {
  const missing = items.filter((i) => !i.done)
  const [next] = missing
  if (!next) return null

  const steps = missing.map(({ title }) => title.charAt(0).toLowerCase() + title.slice(1))

  return (
    <div
      data-ground="card"
      className="mb-6 flex items-center justify-between gap-5 rounded-xl bg-card p-3.5 pl-4 shadow-control"
    >
      <p className="min-w-0">
        Setup isn't finished.{' '}
        <span className="text-muted-foreground">Left to do: {steps.join(', ')}.</span>
      </p>
      <Button size="sm" render={<Link to={next.to} />} nativeButton={false}>
        Finish setup
      </Button>
    </div>
  )
}
