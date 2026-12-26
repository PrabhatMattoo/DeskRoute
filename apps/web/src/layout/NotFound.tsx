import { Link } from 'react-router'
import { Compass } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageContainer } from './PageContainer'
import { EmptyState } from './EmptyState'

export function NotFound() {
  return (
    <PageContainer className="flex flex-1 flex-col">
      <EmptyState
        icon={Compass}
        title="That page doesn't exist"
        description="The link may be old, or what it opened was deleted."
        action={
          <Button render={<Link to="/" />} nativeButton={false}>
            Go to Home
          </Button>
        }
      />
    </PageContainer>
  )
}
