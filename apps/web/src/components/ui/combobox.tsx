import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox'
import { CheckIcon, ChevronDownIcon } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const Combobox = ComboboxPrimitive.Root

/** Drawn as a select, since that is what it is until it opens. */
function ComboboxTrigger({
  className,
  children,
  ...props
}: ComboboxPrimitive.Trigger.Props) {
  return (
    <ComboboxPrimitive.Trigger
      data-slot="combobox-trigger"
      className={cn(
        'flex h-8 items-center justify-between gap-1.5 rounded-lg border-[0.5px] border-input bg-card px-2.5 text-sm shadow-control transition-colors outline-none select-none hover:bg-control-hover active:bg-control-active disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <span className="truncate">{children}</span>
      <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
    </ComboboxPrimitive.Trigger>
  )
}

function ComboboxContent({
  className,
  children,
  placeholder,
  ...props
}: Omit<ComboboxPrimitive.Popup.Props, 'children'> & {
  placeholder: string
  children: ComboboxPrimitive.List.Props['children']
}) {
  return (
    <ComboboxPrimitive.Portal>
      <ComboboxPrimitive.Positioner sideOffset={4} align="end" className="isolate z-50">
        <ComboboxPrimitive.Popup
          data-slot="combobox-content"
          data-ground="menu"
          className={cn(
            'flex max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) origin-(--transform-origin) flex-col overflow-hidden rounded-2xl border-[0.5px] border-border bg-popover text-popover-foreground shadow-medium duration-100 data-open:enter-zoom data-closed:exit-zoom',
            className,
          )}
          {...props}
        >
          <div className="p-1.5 pb-0.5">
            <ComboboxPrimitive.Input
              render={<Input className="w-full" />}
              placeholder={placeholder}
            />
          </div>
          <ComboboxPrimitive.Empty className="px-3 text-muted-foreground not-empty:py-3">
            Nothing matches
          </ComboboxPrimitive.Empty>
          <ComboboxPrimitive.List className="max-h-72 overflow-y-auto overscroll-contain p-1 empty:p-0">
            {children}
          </ComboboxPrimitive.List>
        </ComboboxPrimitive.Popup>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  )
}

function ComboboxItem({ className, children, ...props }: ComboboxPrimitive.Item.Props) {
  return (
    <ComboboxPrimitive.Item
      data-slot="combobox-item"
      className={cn(
        'flex w-full cursor-default items-center gap-2 rounded-md px-1.5 py-1 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground',
        className,
      )}
      {...props}
    >
      {children}
      <span className="flex size-4 shrink-0 items-center justify-center">
        <ComboboxPrimitive.ItemIndicator>
          <CheckIcon className="size-4" />
        </ComboboxPrimitive.ItemIndicator>
      </span>
    </ComboboxPrimitive.Item>
  )
}

export { Combobox, ComboboxContent, ComboboxItem, ComboboxTrigger }
