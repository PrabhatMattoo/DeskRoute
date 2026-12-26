import { cn } from '@/lib/utils'

interface PageHeaderProps {
  title: string
  /** Only what the title can't say, such as a status. */
  description?: React.ReactNode
  /** A control belonging to the page as a whole, such as Test agent. */
  actions?: React.ReactNode
  /** The mark of the company a page is about. */
  logo?: React.ReactNode
  className?: string
}

/** The title every page opens with. */
export function PageHeader({
  title,
  description,
  actions,
  logo,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn('mb-5 flex items-start justify-between gap-6', className)}>
      <div className="flex min-w-0 items-center gap-4">
        {logo}
        <div className="min-w-0">
          <h1
            className={cn(
              'font-semibold tracking-tight text-foreground',
              // Beside a logo the two lines together are as tall as the logo.
              logo ? 'text-lg leading-6' : 'text-xl',
            )}
          >
            {title}
          </h1>
          {description && (
            <p className="text-base text-muted-foreground">{description}</p>
          )}
        </div>
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </header>
  )
}
