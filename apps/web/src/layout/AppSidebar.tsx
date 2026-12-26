import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  Calendar,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  Home,
  LogOut,
  Phone,
  Plug,
  Settings,
  UserRound,
} from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import { SETTINGS_SECTIONS } from '@/features/settings/sections'
import { authClient } from '@/lib/auth-client'
import { fetchers, keys, sessionQuery } from '@/lib/queries'
import { openSignIn } from '@/lib/query-client'
import { cn } from '@/lib/utils'

const NAVIGATION = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/calls', label: 'Calls', icon: Phone },
  { to: '/appointments', label: 'Appointments', icon: Calendar },
  { to: '/escalations', label: 'Escalations', icon: CircleHelp },
  { to: '/integrations', label: 'Integrations', icon: Plug },
] as const

const isWithin = (pathname: string, to: string) =>
  pathname === to || (to !== '/' && pathname.startsWith(`${to}/`))

/** Opens in place, and holds one row for each part of Settings. */
function SettingsItem({ pathname, onLeave }: { pathname: string; onLeave: () => void }) {
  const { state, setOpen, isMobile } = useSidebar()
  const isHere = isWithin(pathname, '/settings')
  const [isUnfolded, setIsUnfolded] = useState(true)
  const isRail = state === 'collapsed' && !isMobile
  const isShown = isUnfolded && !isRail

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={isHere && !isShown}
        aria-expanded={isShown}
        tooltip="Settings"
        onClick={() => {
          // The rail has no room to unfold, so it widens first.
          if (isRail) setOpen(true)
          setIsUnfolded(isRail || !isUnfolded)
        }}
      >
        <Settings />
        <span>Settings</span>
        <ChevronRight
          className={cn(
            '-ml-1 transition-transform md:opacity-0 md:group-focus-within/menu-item:opacity-100 md:group-hover/menu-item:opacity-100',
            isShown && 'rotate-90',
          )}
        />
      </SidebarMenuButton>
      {isShown && (
        <ul className="mt-0.5 flex flex-col gap-0.5">
          {SETTINGS_SECTIONS.map(({ id, label }) => {
            const to = `/settings/${id}`
            return (
              <li key={id}>
                <SidebarMenuButton
                  render={<Link to={to} />}
                  isActive={pathname === to}
                  onClick={onLeave}
                  className="pl-8"
                >
                  <span>{label}</span>
                </SidebarMenuButton>
              </li>
            )
          })}
        </ul>
      )}
    </SidebarMenuItem>
  )
}

function Avatar({ name, image }: { name: string; image?: string | null }) {
  if (image) {
    return (
      <img src={image} alt="" className="size-4 shrink-0 rounded-full object-cover" />
    )
  }
  return (
    <span
      aria-hidden="true"
      className="-m-1 flex size-6 shrink-0 items-center justify-center rounded-full bg-selected font-medium text-foreground"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  )
}

function ProfileMenu({ onLeave }: { onLeave: () => void }) {
  const { data: session } = useQuery(sessionQuery)
  const signOut = useMutation({
    mutationFn: () => authClient.signOut({ fetchOptions: { throw: true } }),
    onSuccess: openSignIn,
  })
  const name = session?.user.name ?? ''

  return (
    <SidebarMenuItem>
      <Menu>
        <MenuTrigger
          render={<SidebarMenuButton aria-label={`Account menu for ${name}`} />}
        >
          <Avatar name={name} image={session?.user.image} />
          <span className="ml-1 font-medium text-foreground">{name}</span>
          <ChevronsUpDown className="ml-auto" />
        </MenuTrigger>
        <MenuContent side="top">
          <MenuItem render={<Link to="/settings/account" />} onClick={onLeave}>
            <UserRound /> Account
          </MenuItem>
          <MenuItem onClick={() => signOut.mutate()}>
            <LogOut /> Sign out
          </MenuItem>
        </MenuContent>
      </Menu>
    </SidebarMenuItem>
  )
}

export function AppSidebar() {
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()
  const { data: settings } = useQuery({
    queryKey: keys.settings,
    queryFn: fetchers.settings,
  })
  const { data: waiting } = useQuery({
    queryKey: keys.questions('waiting'),
    queryFn: () => fetchers.questions('waiting'),
  })
  const closeOnPhone = () => setOpenMobile(false)

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-8 items-center gap-2 pl-2 group-data-[collapsible=icon]:pl-0">
          <span className="truncate font-semibold text-foreground group-data-[collapsible=icon]:hidden">
            {settings?.business.name}
          </span>
          <SidebarTrigger
            size="icon"
            className="ml-auto shrink-0 group-data-[collapsible=icon]:ml-0"
          />
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAVIGATION.map(({ to, label, icon: Icon }) => (
                <SidebarMenuItem key={to}>
                  <SidebarMenuButton
                    render={<Link to={to} />}
                    isActive={isWithin(pathname, to)}
                    tooltip={label}
                    onClick={closeOnPhone}
                  >
                    <Icon />
                    <span>{label}</span>
                  </SidebarMenuButton>
                  {to === '/escalations' && Boolean(waiting?.length) && (
                    <SidebarMenuBadge>{waiting?.length}</SidebarMenuBadge>
                  )}
                </SidebarMenuItem>
              ))}
              <SettingsItem pathname={pathname} onLeave={closeOnPhone} />
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <ProfileMenu onLeave={closeOnPhone} />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
