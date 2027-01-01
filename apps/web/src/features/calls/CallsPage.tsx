import { useDeferredValue, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Phone } from 'lucide-react'
import { SearchBox } from '@/components/ui/search-box'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { EmptyState } from '@/layout/EmptyState'
import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'
import type { CallOutcome } from '@/lib/api-types'
import { PERIOD_NAMES } from '@/lib/formatters'
import { fetchers, keys } from '@/lib/queries'
import { callOutcomeConfig } from '@/lib/status-config'
import type { Period } from '@/lib/types'
import { CallsTable } from './CallsTable'

const OUTCOMES: [CallOutcome | null, string][] = [
  [null, 'Any outcome'],
  ['booked', callOutcomeConfig.booked.label],
  ['question', callOutcomeConfig.question.label],
  ['answered', callOutcomeConfig.answered.label],
  ['abandoned', callOutcomeConfig.abandoned.label],
  ['error', callOutcomeConfig.error.label],
]

const PERIODS: [Period | null, string][] = [
  [null, 'Any time'],
  ['today', PERIOD_NAMES.today],
  ['7d', PERIOD_NAMES['7d']],
  ['30d', PERIOD_NAMES['30d']],
]

interface FilterProps<T extends string> {
  label: string
  options: [T | null, string][]
  value: T | null
  onChange: (value: T | null) => void
}

/** Null is no filter at all, and stands first. */
function Filter<T extends string>({ label, options, value, onChange }: FilterProps<T>) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-field-sm" aria-label={label}>
        <SelectValue>{options.find(([option]) => option === value)?.[1]}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map(([option, name]) => (
          <SelectItem key={name} value={option}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function CallsPage() {
  const { data: settings } = useQuery({
    queryKey: keys.settings,
    queryFn: fetchers.settings,
  })
  const [search, setSearch] = useState('')
  const [outcome, setOutcome] = useState<CallOutcome | null>(null)
  const [period, setPeriod] = useState<Period | null>(null)
  const settledSearch = useDeferredValue(search.trim())
  const isFiltered = Boolean(settledSearch || outcome || period)

  return (
    <PageContainer>
      <PageHeader
        title="Calls"
        description={
          settings
            ? `Answered in the last ${settings.keepCallsDays} days. Older calls are deleted.`
            : 'Answered by your agent'
        }
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <SearchBox
          label="Search by name, number or summary"
          value={search}
          onChange={setSearch}
        />
        <Filter
          label="Outcome"
          options={OUTCOMES}
          value={outcome}
          onChange={setOutcome}
        />
        <Filter label="Time" options={PERIODS} value={period} onChange={setPeriod} />
      </div>
      <CallsTable
        search={settledSearch || undefined}
        outcome={outcome ?? undefined}
        period={period ?? undefined}
        empty={
          isFiltered ? (
            <p className="py-2 text-muted-foreground">
              No matching calls. Clear the search or the filters.
            </p>
          ) : (
            <EmptyState
              icon={Phone}
              title="No calls yet"
              description="Press Test agent on Home to make the first call."
            />
          )
        }
      />
    </PageContainer>
  )
}
