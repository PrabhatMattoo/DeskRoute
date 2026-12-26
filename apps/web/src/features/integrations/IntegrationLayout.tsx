import { ArrowUpRight } from 'lucide-react'
import { Section } from '@/components/ui/settings-list'
import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'
import { cn } from '@/lib/utils'
import type { Identity } from './catalog'
import { IntegrationLogo } from './IntegrationLogo'
import { STATUS_COLOUR, type Status } from './status'

interface IntegrationLayoutProps {
  name: string
  identity: Identity
  /** What the agent does with it. */
  usedFor: string
  status: Status | null
  children: React.ReactNode
}

/** One layout for every integration: who it is, what it is for, and then its settings. */
export function IntegrationLayout({
  name,
  identity,
  usedFor,
  status,
  children,
}: IntegrationLayoutProps) {
  return (
    <PageContainer
      size="form"
      trail={{ to: '/integrations', parent: 'Integrations', name }}
    >
      <PageHeader
        logo={<IntegrationLogo logo={identity.logo} size="page" />}
        title={name}
        description={identity.summary}
        actions={
          status && (
            <span role="status" className={cn('font-medium', STATUS_COLOUR[status])}>
              {status}
            </span>
          )
        }
      />

      <Section>
        <li className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 px-4 py-3">
          <p>
            <span className="font-medium">Used for</span>
            <span className="ml-3 text-muted-foreground">{usedFor}</span>
          </p>
          <ExternalLink href={identity.docs.url}>{identity.docs.name} docs</ExternalLink>
        </li>
        <li className="mx-4 border-t border-border py-4 leading-relaxed">
          {identity.about}
        </li>
      </Section>

      {children}
    </PageContainer>
  )
}

export function ExternalLink({
  href,
  children,
}: {
  href: string
  children: React.ReactNode
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-0.5 font-medium text-muted-foreground hover:text-foreground"
    >
      {children}
      <ArrowUpRight className="size-4" />
    </a>
  )
}
