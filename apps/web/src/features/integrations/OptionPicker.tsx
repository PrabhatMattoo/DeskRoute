import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxContent,
  ComboboxItem,
  ComboboxTrigger,
} from '@/components/ui/combobox'
import type { AiVoice } from '@/lib/api-types'
import { cn } from '@/lib/utils'

/** One sample at a time, and none once the page is left. */
function useSample() {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)

  const stop = () => {
    audio.current?.pause()
    audio.current = null
    setPlaying(null)
  }
  const toggle = (url: string) => {
    const wasPlaying = playing === url
    stop()
    if (wasPlaying) return
    const next = new Audio(url)
    next.onended = stop
    audio.current = next
    setPlaying(url)
    next.play().catch(stop)
  }
  useEffect(() => () => audio.current?.pause(), [])
  return { playing, toggle }
}

/** A model carries only its name. */
type Option = Pick<AiVoice, 'id' | 'name'> & Partial<AiVoice>

interface OptionPickerProps {
  id: string
  label: string
  options: Option[]
  value: string | null
  onChange: (id: string) => void
}

/** A provider's list, searched by name. An option with a sample can be heard before it is chosen. */
export function OptionPicker({ id, label, options, value, onChange }: OptionPickerProps) {
  const { playing, toggle } = useSample()
  const selected = options.find((option) => option.id === value) ?? null
  const hasSamples = options.some((option) => option.sampleUrl)

  return (
    <div className="flex items-center gap-1">
      <Combobox
        items={options}
        value={selected}
        onValueChange={(option) => option && onChange(option.id)}
        itemToStringLabel={(option) =>
          option.detail ? `${option.name} ${option.detail}` : option.name
        }
        isItemEqualToValue={(a, b) => a.id === b.id}
      >
        <ComboboxTrigger
          id={id}
          className="w-field-lg max-w-full"
          disabled={!options.length}
        >
          {selected?.name ??
            (options.length
              ? `Choose a ${label.toLowerCase()}`
              : `No ${label.toLowerCase()}s available`)}
        </ComboboxTrigger>
        <ComboboxContent placeholder={`Search ${label.toLowerCase()}s`}>
          {(option: Option) => (
            <ComboboxItem key={option.id} value={option}>
              <span className={cn('truncate', option.detail ? 'shrink-0' : 'flex-1')}>
                {option.name}
              </span>
              {option.detail && (
                <span className="min-w-0 flex-1 truncate text-right text-muted-foreground">
                  {option.detail}
                </span>
              )}
              {option.sampleUrl && (
                // The same button sits beside the list for the keyboard, which can't reach into an option.
                <span
                  aria-hidden="true"
                  className="flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-selected"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggle(option.sampleUrl!)
                  }}
                >
                  {playing === option.sampleUrl ? (
                    <Pause className="size-3.5" />
                  ) : (
                    <Play className="size-3.5" />
                  )}
                </span>
              )}
            </ComboboxItem>
          )}
        </ComboboxContent>
      </Combobox>
      {hasSamples && (
        <Button
          variant="ghost"
          size="icon"
          disabled={!selected?.sampleUrl}
          aria-label={
            playing === selected?.sampleUrl ? 'Stop the sample' : 'Play a sample'
          }
          onClick={() => selected?.sampleUrl && toggle(selected.sampleUrl)}
        >
          {selected?.sampleUrl && playing === selected.sampleUrl ? <Pause /> : <Play />}
        </Button>
      )}
    </div>
  )
}
