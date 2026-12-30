import type { AppSettings } from '@/lib/api-types'

export type Status = 'In use' | 'Connected' | 'Setup pending' | 'Reconnect'

/** Green works, and yellow waits on the owner. Not being connected goes without saying. */
export const STATUS_COLOUR: Record<Status, string> = {
  'In use': 'text-positive',
  Connected: 'text-positive',
  'Setup pending': 'text-attention',
  Reconnect: 'text-attention',
}

/** A number brought from LiveKit Cloud to a server of your own, which takes no call for it yet. */
export const isAwaitingAddresses = ({ business, needsProviderAddresses }: AppSettings) =>
  needsProviderAddresses &&
  business.phoneNumber !== null &&
  !business.phoneNumber.allowedAddresses

export function phoneStatus(settings: AppSettings): Status | null {
  const line = settings.business.phoneNumber
  if (!line) return null
  return line.lastCallAt && !isAwaitingAddresses(settings) ? 'In use' : 'Setup pending'
}
