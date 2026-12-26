import { Phone } from 'lucide-react'
import { cn } from '@/lib/utils'

/** White whatever it sits on, since companies draw their marks for a white page. */
export function IntegrationLogo({
  logo,
  size = 'card',
}: {
  logo: string | null
  size?: 'card' | 'page'
}) {
  const mark = size === 'card' ? 'size-5' : 'size-7'
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-lg border border-tile-edge bg-white',
        size === 'card' ? 'size-9' : 'size-12',
      )}
    >
      {logo ? (
        <img src={logo} alt="" className={cn(mark, 'object-contain')} />
      ) : (
        <Phone className={cn(mark, 'text-foreground')} strokeWidth={1.75} />
      )}
    </span>
  )
}
