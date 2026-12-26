import { Link } from 'react-router'

/** A page inside another: the page it belongs to, and its own name once that is known. */
export interface Trail {
  to: string
  parent: string
  name?: string | undefined
}

/** The same strip over every page, so each one begins at the same height. Only a page inside another writes in it. */
export function TopBar({ trail }: { trail?: Trail | undefined }) {
  return (
    <div className="flex h-11 shrink-0 items-center px-4 max-md:pl-14">
      {trail && (
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2">
          <Link to={trail.to} className="text-muted-foreground hover:text-foreground">
            {trail.parent}
          </Link>
          {trail.name && (
            <>
              <span aria-hidden="true" className="text-muted-foreground">
                /
              </span>
              <span aria-current="page" className="truncate font-medium">
                {trail.name}
              </span>
            </>
          )}
        </nav>
      )}
    </div>
  )
}
