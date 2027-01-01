import type { UseQueryResult } from '@tanstack/react-query'
import { Row, Section } from '@/components/ui/settings-list'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import type { AiIntegrations, AiOptions, AiProvider } from '@/lib/api-types'
import { failureMessage } from '@/lib/request-failure'
import { JOB_NAMES } from './catalog'
import { OptionPicker } from './OptionPicker'

/** What the owner has changed about one job and not saved yet. */
export interface Draft {
  isOn?: boolean
  model?: string
  voice?: string
}

const has = (list: { id: string }[], id: string | null | undefined) =>
  list.some((option) => option.id === id)

/** One job as the page shows it: what is saved, with the draft over it. */
export function jobState(
  { job, chosen }: AiIntegrations['jobs'][number],
  provider: AiProvider | null,
  draft: Draft,
  options: UseQueryResult<AiOptions>,
) {
  const { models = [], voices = [] } = options.data ?? {}
  const isSaved = chosen.provider === provider
  const model = draft.model ?? (isSaved ? chosen.model : (models[0]?.id ?? null))
  const voicesOfModel = voices.filter(
    ({ modelIds }) => !modelIds || modelIds.includes(model ?? ''),
  )
  const wanted = draft.voice ?? (isSaved ? chosen.voice : null)
  return {
    job,
    draft,
    options,
    isSaved,
    isOn: draft.isOn ?? isSaved,
    models,
    model,
    voices: voicesOfModel,
    // Another model can leave the voice behind, and the first of its own then stands in.
    voice: has(voicesOfModel, wanted) ? wanted : (voicesOfModel[0]?.id ?? null),
    chosen,
  }
}

type JobState = ReturnType<typeof jobState>

/** What saving would send, or null while there is nothing to save. */
export function changeOf(state: JobState, provider: AiProvider | null) {
  const { job, isOn, isSaved, models, model, voice, chosen } = state
  if (!isOn) {
    const nobody = { provider: null, model: null, voice: null }
    return isSaved ? { job, choice: nobody } : null
  }
  if (!has(models, model)) return null
  if (isSaved && model === chosen.model && voice === chosen.voice) return null
  return { job, choice: { provider, model, voice } }
}

interface JobSectionProps {
  state: JobState
  /** Whose page this is. */
  provider: string
  /** Who does the job today, and who gets it when it is turned off. Null is nobody. */
  doneBy: string | null
  fallsBackTo: string | null
  isLocked: boolean
  onChange: (draft: Draft) => void
}

export function JobSection({
  state,
  provider,
  doneBy,
  fallsBackTo,
  isLocked,
  onChange,
}: JobSectionProps) {
  const { job, draft, options, isOn, isSaved, models, model, voices, voice } = state
  const name = JOB_NAMES[job]
  const mishears = models.find(({ id }) => id === model)?.learnsNames === false
  const explain = isSaved
    ? isOn
      ? isLocked
        ? `To stop, choose another provider for ${name.toLowerCase()}`
        : undefined
      : fallsBackTo
        ? `Goes back to ${fallsBackTo}`
        : "Your agent can't answer calls without a provider"
    : !doneBy
      ? 'No provider is chosen yet'
      : isOn
        ? `Replaces ${doneBy}`
        : `Done by ${doneBy} now`

  return (
    <Section title={name}>
      <Row title={`Use ${provider}`} description={explain}>
        <Switch
          aria-label={`Use for ${name.toLowerCase()}`}
          checked={isOn}
          disabled={isLocked}
          onCheckedChange={(next) => onChange({ ...draft, isOn: next })}
        />
      </Row>
      {isOn && (
        <Row
          title="Model"
          htmlFor={`${job}-model`}
          description={mishears ? "May mishear your business's names" : undefined}
        >
          {options.isPending ? (
            <Skeleton className="h-8 w-field-lg max-w-full" />
          ) : options.isError ? (
            <p role="alert" className="text-destructive">
              {failureMessage(options.error)}
            </p>
          ) : (
            <OptionPicker
              id={`${job}-model`}
              label="Model"
              options={models}
              value={model}
              onChange={(id) => onChange({ ...draft, model: id })}
            />
          )}
        </Row>
      )}
      {isOn && voices.length > 0 && (
        <Row title="Voice" htmlFor={`${job}-voice`}>
          <OptionPicker
            id={`${job}-voice`}
            label="Voice"
            options={voices}
            value={voice}
            onChange={(id) => onChange({ ...draft, voice: id })}
          />
        </Row>
      )}
    </Section>
  )
}
