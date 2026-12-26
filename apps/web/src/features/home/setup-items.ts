import type { AppSettings, CalendarStatus } from '@/lib/api-types'

export interface SetupItem {
  id: 'models' | 'services' | 'hours' | 'calendar'
  title: string
  description: string
  minutes: string
  action: string
  to: string
  done: boolean
}

/** What stands between answering a phone and booking on it. Until Google has answered for
 *  the calendar, the owner's own choice of one stands. */
export function setupItems(
  settings: AppSettings,
  calendar: CalendarStatus | undefined,
): SetupItem[] {
  return [
    ...(settings.setup.needsModels
      ? [
          {
            id: 'models' as const,
            title: 'Connect an AI provider',
            description: 'What your agent hears, thinks and speaks with',
            minutes: '3 min',
            action: 'Connect',
            to: '/integrations',
            done: false,
          },
        ]
      : []),
    {
      id: 'services',
      title: 'Add your services',
      description: 'What callers can book',
      minutes: '2 min',
      action: 'Add services',
      to: '/settings/services',
      done: settings.business.services.length > 0,
    },
    {
      id: 'hours',
      title: 'Set your opening hours',
      description: 'Now Monday to Friday, 9 to 5',
      minutes: '1 min',
      action: 'Check hours',
      to: '/settings/hours',
      done: settings.setup.hoursSeen,
    },
    {
      id: 'calendar',
      title: 'Connect your calendar',
      description: 'Where appointments go',
      minutes: '1 min',
      action: 'Connect',
      to: '/integrations/google-calendar',
      done: settings.business.calendarChosen && !calendar?.broken,
    },
  ]
}
