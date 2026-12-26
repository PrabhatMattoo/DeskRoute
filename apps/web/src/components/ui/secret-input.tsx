import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/** A secret being typed, hidden until its eye is pressed. */
export function SecretInput({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, 'type'>) {
  const [isShown, setIsShown] = useState(false)

  return (
    <div className={cn('relative', className)}>
      <Input
        {...props}
        type={isShown ? 'text' : 'password'}
        autoComplete="off"
        spellCheck={false}
        className="w-full pr-9"
      />
      <Button
        variant="ghost"
        size="icon-sm"
        className="absolute top-0.5 right-0.5"
        aria-label={isShown ? 'Hide the key' : 'Show the key'}
        aria-pressed={isShown}
        onClick={() => setIsShown((shown) => !shown)}
      >
        {isShown ? <EyeOff /> : <Eye />}
      </Button>
    </div>
  )
}
