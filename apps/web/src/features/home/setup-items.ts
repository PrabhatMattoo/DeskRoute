import type { AppSettings, CalendarStatus } from '@/lib/api-types'

export interface SetupItem {
  id: 'services' | 'hours' | 'calendar'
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
    {
      id: 'services',
      title: 'Add your services',
      description:
        'Your agent quotes and books from this list, so a caller can book only what it holds.',
      minutes: '2 min',
      action: 'Add services',
      to: '/settings?tab=business',
      done: settings.business.services.length > 0,
    },
    {
      id: 'hours',
      title: 'Set your opening hours',
      description:
        'They start at Monday to Friday, nine to five. Change them if that is not you.',
      minutes: '1 min',
      action: 'Check hours',
      to: '/settings?tab=hours',
      done: settings.setup.hoursSeen,
    },
    {
      id: 'calendar',
      title: 'Connect your calendar',
      description:
        'Your agent reads it before offering a time, and writes the booking into it.',
      minutes: '1 min',
      action: 'Connect',
      to: '/integrations/google-calendar',
      done: settings.business.calendarChosen && !calendar?.broken,
    },
  ]
}
