import { useQuery } from '@tanstack/react-query'
import { Phone } from 'lucide-react'
import googleCalendarLogo from '@/assets/logos/google-calendar.svg'
import { Skeleton } from '@/components/ui/skeleton'
import { PageContainer } from '@/layout/PageContainer'
import { PageHeader } from '@/layout/PageHeader'
import { formatPhone } from '@/lib/formatters'
import { calendarQuery, fetchers, keys } from '@/lib/queries'
import { IntegrationCard } from './IntegrationCard'

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-base font-semibold tracking-tight text-foreground">{title}</h2>
      <ul className="mt-3 grid gap-3 @md:grid-cols-2 @2xl:grid-cols-3">{children}</ul>
    </section>
  )
}

export function IntegrationsPage() {
  const { data: settings } = useQuery({
    queryKey: keys.settings,
    queryFn: fetchers.settings,
  })
  const { data: calendar } = useQuery(calendarQuery)
  const phone = settings?.business.phoneNumber

  return (
    <PageContainer>
      <PageHeader title="Integrations" description="What your agent connects to" />
      {!settings ? (
        <Skeleton className="h-28 w-full rounded-xl" />
      ) : (
        <>
          <Group title="Calendar">
            <IntegrationCard
              to="/integrations/google-calendar"
              logo={<img src={googleCalendarLogo} alt="" className="size-5" />}
              name="Google Calendar"
              description={
                calendar?.connected?.name ?? 'Check availability and book appointments'
              }
              status={
                calendar?.connected ? 'Connected' : calendar?.broken ? 'Reconnect' : null
              }
            />
          </Group>
          <Group title="Phone">
            <IntegrationCard
              to="/integrations/phone-number"
              logo={<Phone className="size-[17px]" strokeWidth={1.75} />}
              name="Phone number"
              description={
                phone ? formatPhone(phone.number) : 'Take calls from customers'
              }
              status={phone ? (phone.lastCallAt ? 'Connected' : 'Setup pending') : null}
            />
          </Group>
        </>
      )}
    </PageContainer>
  )
}
