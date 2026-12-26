import { cn } from '@/lib/utils'
import { TopBar, type Trail } from './TopBar'

type Size = 'page' | 'form'

/**
 * The two widths in the product, named in `index.css`: `page` for lists and
 * tables, `form` for anything set up or filled in.
 */
const sizeWidth: Record<Size, string> = {
  page: 'max-w-page',
  form: 'max-w-form',
}

interface PageContainerProps {
  children: React.ReactNode
  className?: string
  size?: Size
  /** Where a page inside another sits. */
  trail?: Trail
}

export function PageContainer({
  children,
  className,
  size = 'page',
  trail,
}: PageContainerProps) {
  return (
    <>
      <TopBar trail={trail} />
      <div
        className={cn(
          '@container mx-auto w-full px-7 pt-4 pb-7',
          sizeWidth[size],
          className,
        )}
      >
        {children}
      </div>
    </>
  )
}
