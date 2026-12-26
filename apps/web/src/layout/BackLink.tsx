import { Link } from 'react-router'
import { ChevronLeft } from 'lucide-react'

/** The way out of a page that sits inside another. */
export function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="mb-5 inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
    >
      <ChevronLeft className="size-4" />
      {children}
    </Link>
  )
}
