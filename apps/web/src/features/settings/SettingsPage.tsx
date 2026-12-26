import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'

interface SettingsPageProps {
  title: string
  description: string
  actions?: React.ReactNode
  children: React.ReactNode
}

/** The frame every part of Settings shares. */
export function SettingsPage({
  title,
  description,
  actions,
  children,
}: SettingsPageProps) {
  return (
    <PageContainer size="form">
      <PageHeader title={title} description={description} actions={actions} />
      {children}
    </PageContainer>
  )
}
