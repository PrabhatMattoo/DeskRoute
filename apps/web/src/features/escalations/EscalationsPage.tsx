import { useSearchParams } from 'react-router'
import type { QuestionStatus } from '@/lib/api-types'
import { FilterPills } from '@/components/ui/filter-pills'
import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'
import { AnsweredTab } from './AnsweredTab'
import { WaitingTab } from './WaitingTab'

const TABS = [
  { id: 'waiting', label: 'Waiting' },
  { id: 'answered', label: 'Answered' },
] as const satisfies readonly { id: QuestionStatus; label: string }[]

export function EscalationsPage() {
  const [params, setParams] = useSearchParams()
  const tab: QuestionStatus = params.get('tab') === 'answered' ? 'answered' : 'waiting'

  function setTab(next: QuestionStatus) {
    const p = new URLSearchParams(params)
    p.set('tab', next)
    setParams(p, { replace: true })
  }

  return (
    <PageContainer className="flex flex-1 flex-col">
      <PageHeader
        title="Escalations"
        description="Questions your agent couldn't answer, and the answers it has learned."
      />
      <FilterPills
        options={TABS}
        value={tab}
        onChange={setTab}
        label="Question status"
        className="mb-5"
      />
      {tab === 'waiting' ? <WaitingTab /> : <AnsweredTab />}
    </PageContainer>
  )
}
