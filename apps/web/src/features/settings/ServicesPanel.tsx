import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { RecordDrawer } from '@/components/ui/record-drawer'
import { useRecordDraft } from '@/hooks/useRecordDraft'
import { client } from '@/lib/client'
import { keys } from '@/lib/queries'
import { formatMinutes, UNIT } from '@/lib/formatters'
import { emptyService } from '@/lib/service-defaults'
import type { AppSettings, Service, ServiceDraft } from '@/lib/api-types'
import { Section, Row, SubRow } from '@/components/ui/settings-list'
import { NumberField } from '@/components/ui/number-field'
import { ExtraTime } from './ExtraTime'
import { useServerSeed } from './useServerSeed'
import { SaveBar } from '@/components/ui/save-bar'
import { SettingsPage } from './SettingsPage'

/** A row being edited. An existing service carries its id, a new one does not. */
type Row_ = ServiceDraft & { id?: string }

function serviceChanged(row: Row_, original: Service): boolean {
  return (
    row.name !== original.name ||
    row.price !== original.price ||
    (row.description ?? '') !== (original.description ?? '') ||
    row.durationMinutes !== original.durationMinutes ||
    row.bufferBeforeMinutes !== original.bufferBeforeMinutes ||
    row.bufferAfterMinutes !== original.bufferAfterMinutes
  )
}

function summarise(s: Row_): string {
  const parts = [formatMinutes(s.durationMinutes)]
  if (s.bufferBeforeMinutes > 0)
    parts.push(`${formatMinutes(s.bufferBeforeMinutes)} held before`)
  if (s.bufferAfterMinutes > 0)
    parts.push(`${formatMinutes(s.bufferAfterMinutes)} held after`)
  return parts.join(' · ')
}

export function ServicesPanel({ settings }: { settings: AppSettings }) {
  const qc = useQueryClient()
  const server = settings.business

  const [rows, setRows] = useState<Row_[]>(() => server.services.map((s) => ({ ...s })))
  /* `index: null` is a record being added, which joins `rows` only on save. */
  const {
    draft,
    open: drawerOpen,
    edit: editDraft,
    patch: patchDraft,
    close: closeDrawer,
    reset: resetDraft,
    clear: clearDraft,
  } = useRecordDraft<{ index: number | null; value: Row_ }>()

  const changes = useMemo(() => {
    const out: string[] = []
    const original = new Map(server.services.map((s) => [s.id, s]))
    const surviving = new Set(rows.map((r) => r.id).filter(Boolean))
    const removed = server.services.filter((s) => !surviving.has(s.id)).length
    const added = rows.filter((r) => !r.id && r.name.trim()).length
    const edited = rows.filter((r) => {
      const before = r.id ? original.get(r.id) : undefined
      return before && serviceChanged(r, before)
    }).length
    const count = (n: number, done: string) =>
      n > 0 && out.push(`${n} ${n === 1 ? 'service' : 'services'} ${done}`)
    count(added, 'added')
    count(edited, 'changed')
    count(removed, 'deleted')
    return out
  }, [rows, server])

  /* A save re-seeds so a new service picks up the id it was given and cannot be
     created twice. A background refetch must not, or it eats the edit. */
  const expectReseed = useServerSeed(server, changes.length > 0, () => {
    setRows(server.services.map((s) => ({ ...s })))
    resetDraft()
  })

  /* The agent books a service by name, so two rows sharing one leave it unable
     to tell them apart. `services_business_name_idx` holds the same line. */
  const names = rows.map((r) => r.name.trim().toLowerCase())
  const repeated = rows.find((_, i) => names.indexOf(names[i]!) !== i)

  const save = useMutation({
    mutationFn: async () => {
      const original = new Map(server.services.map((s) => [s.id, s]))
      const surviving = new Set(rows.flatMap((r) => r.id ?? []))

      /* Deletes first, so a rename reusing a removed service's name does not
         collide with the row on its way out. */
      await Promise.all(
        server.services
          .filter((s) => !surviving.has(s.id))
          .map((s) =>
            parseResponse(client.admin.services[':id'].$delete({ param: { id: s.id } })),
          ),
      )
      await Promise.all([
        ...rows
          .filter((r) => {
            const before = r.id ? original.get(r.id) : undefined
            return before && serviceChanged(r, before)
          })
          .map(({ id, ...draft }) =>
            parseResponse(
              client.admin.services[':id'].$patch({ param: { id: id! }, json: draft }),
            ),
          ),
        ...rows
          .filter((r) => !r.id && r.name.trim())
          .map(({ id: _id, ...draft }) =>
            parseResponse(client.admin.services.$post({ json: draft })),
          ),
      ])
    },
    onSuccess: async () => {
      expectReseed()
      await qc.invalidateQueries({ queryKey: keys.settings })
      toast.success('Services saved')
    },
    // What was saved before the failure is not sent again.
    onError: () => qc.invalidateQueries({ queryKey: keys.settings }),
  })

  function discard() {
    setRows(server.services.map((s) => ({ ...s })))
    resetDraft()
  }

  const patch = (next: Partial<ServiceDraft>) =>
    patchDraft((d) => ({ ...d, value: { ...d.value, ...next } }))

  function commit() {
    if (!draft) return
    setRows((rs) =>
      draft.index === null
        ? [...rs, draft.value]
        : rs.map((r, i) => (i === draft.index ? draft.value : r)),
    )
    closeDrawer()
  }

  function removeDraft() {
    if (draft?.index !== null && draft) {
      setRows((rs) => rs.filter((_, i) => i !== draft.index))
    }
    closeDrawer()
  }

  return (
    <SettingsPage
      title="Services"
      description="What callers can ask about and book"
      actions={
        <Button onClick={() => editDraft({ index: null, value: emptyService() })}>
          <Plus />
          Add service
        </Button>
      }
    >
      {rows.length === 0 && (
        <p className="text-muted-foreground">
          No services yet. Your agent can only book what is listed here.
        </p>
      )}
      <Section empty={rows.length === 0}>
        {rows.map((row, i) => (
          <Row
            key={row.id ?? `new-${i}`}
            title={row.name || 'Untitled service'}
            description={summarise(row)}
          >
            <div className="flex items-center gap-4">
              <span className="font-medium">{row.price}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => editDraft({ index: i, value: row })}
              >
                Edit
              </Button>
            </div>
          </Row>
        ))}
      </Section>

      {draft && (
        <RecordDrawer
          open={drawerOpen}
          onOpenChange={(v) => !v && closeDrawer()}
          onClosed={clearDraft}
          title={draft.index === null ? 'New service' : draft.value.name || 'Service'}
          saveLabel="Done"
          saveDisabled={!draft.value.name.trim()}
          onSave={commit}
          onRemove={draft.index === null ? undefined : removeDraft}
          removeLabel="Delete service"
        >
          <SubRow title="Name" htmlFor="svc-name">
            <Input
              id="svc-name"
              className="w-field-md"
              value={draft.value.name}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </SubRow>
          <SubRow title="Price" htmlFor="svc-price">
            <Input
              id="svc-price"
              className="w-field-md"
              placeholder="$45, or from $150"
              value={draft.value.price}
              onChange={(e) => patch({ price: e.target.value })}
            />
          </SubRow>
          <SubRow title="Length" htmlFor="svc-length">
            <NumberField
              id="svc-length"
              label="Appointment length in minutes"
              unit={UNIT.minutes}
              value={draft.value.durationMinutes}
              onChange={(durationMinutes) => patch({ durationMinutes })}
            />
          </SubRow>
          <SubRow title="Details" htmlFor="svc-desc" stacked>
            <Textarea
              id="svc-desc"
              rows={2}
              className="w-full resize-none"
              placeholder="Please arrive five minutes early"
              value={draft.value.description}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </SubRow>
          <ExtraTime
            before={draft.value.bufferBeforeMinutes}
            after={draft.value.bufferAfterMinutes}
            onChange={(bufferBeforeMinutes, bufferAfterMinutes) =>
              patch({ bufferBeforeMinutes, bufferAfterMinutes })
            }
          />
        </RecordDrawer>
      )}

      <SaveBar
        changes={changes}
        problem={
          repeated &&
          `Two services are called "${repeated.name.trim()}". Rename one of them.`
        }
        saving={save.isPending}
        onSave={() => save.mutate()}
        onDiscard={discard}
      />
    </SettingsPage>
  )
}
