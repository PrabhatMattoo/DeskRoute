import { Link } from 'react-router'
import { cn } from '@/lib/utils'

export type IntegrationStatus = 'Connected' | 'Setup pending' | 'Reconnect'

interface IntegrationCardProps {
  to: string
  logo: React.ReactNode
  name: string
  description: string
  status: IntegrationStatus | null
}

export function IntegrationCard({
  to,
  logo,
  name,
  description,
  status,
}: IntegrationCardProps) {
  return (
    <li>
      <Link
        to={to}
        className="flex h-full flex-col rounded-xl bg-card p-4 shadow-control transition-colors hover:bg-control-hover"
      >
        <span className="flex items-center justify-between gap-3">
          <span className="flex size-8 items-center justify-center rounded-lg bg-sunk-1 text-secondary-foreground">
            {logo}
          </span>
          {status && (
            <span
              className={cn(
                status === 'Connected' ? 'text-foreground' : 'text-muted-foreground',
                'font-medium',
              )}
            >
              {status}
            </span>
          )}
        </span>
        <span className="mt-3 font-medium text-foreground">{name}</span>
        <span className="mt-0.5 text-muted-foreground">{description}</span>
      </Link>
    </li>
  )
}
