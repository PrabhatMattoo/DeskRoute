import { Outlet } from 'react-router'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { AppSidebar } from './AppSidebar'

export function AppLayout() {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="stage-float my-2 mr-2 max-md:ml-2">
        {/* On a phone the sidebar is closed, so what opens it stands in the page's top bar. */}
        <SidebarTrigger size="icon" className="absolute top-1.5 left-4 md:hidden" />
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  )
}
