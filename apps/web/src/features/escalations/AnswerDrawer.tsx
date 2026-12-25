import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { RecordDrawer } from '@/components/ui/record-drawer'
import { Textarea } from '@/components/ui/textarea'
import type { useRecordDraft } from '@/hooks/useRecordDraft'
import { client } from '@/lib/client'
import { useRefreshQuestions } from './useRefreshQuestions'

export interface AnswerDraft {
  id: string
  question: string
  answer: string
}

export function AnswerDrawer({
  record: { draft, open, patch, close, clear },
}: {
  record: ReturnType<typeof useRecordDraft<AnswerDraft>>
}) {
  const refresh = useRefreshQuestions()
  const [confirmDelete, setConfirmDelete] = useState(false)

  const save = useMutation({
    mutationFn: ({ id, answer }: AnswerDraft) =>
      parseResponse(
        client.admin.questions[':id'].$patch({ param: { id }, json: { answer } }),
      ),
    onSuccess: () => {
      close()
      toast.success('Answer saved')
    },
    onSettled: refresh,
  })

  const remove = useMutation({
    mutationFn: (id: string) =>
      parseResponse(client.admin.questions[':id'].$delete({ param: { id } })),
    onSuccess: () => {
      close()
      toast.success('Answer deleted')
    },
    onSettled: refresh,
  })

  if (!draft) return null
  const { id, question, answer } = draft

  return (
    <RecordDrawer
      open={open}
      onOpenChange={(v) => !v && close()}
      onClosed={clear}
      title="Edit answer"
      description={question}
      saveLabel={save.isPending ? 'Saving' : 'Save'}
      saveDisabled={!answer.trim() || save.isPending}
      onSave={() => save.mutate(draft)}
      onRemove={() => setConfirmDelete(true)}
      removeLabel="Delete answer"
    >
      <label htmlFor="answer" className="mb-2 block font-medium text-foreground">
        Your answer
      </label>
      <Textarea
        id="answer"
        className="min-h-28 resize-none"
        value={answer}
        onChange={(e) => patch((d) => ({ ...d, answer: e.target.value }))}
      />

      {/* Inside the drawer, so Escape closes the confirmation and leaves the drawer. */}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this answer?"
        description="Your agent stops using the answer, and the next caller who asks is passed to you. You can't undo this."
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          await remove.mutateAsync(id)
        }}
      />
    </RecordDrawer>
  )
}
