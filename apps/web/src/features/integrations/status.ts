export type Status = 'In use' | 'Connected' | 'Setup pending' | 'Reconnect'

/** Green works, and yellow waits on the owner. Not being connected goes without saying. */
export const STATUS_COLOUR: Record<Status, string> = {
  'In use': 'text-positive',
  Connected: 'text-positive',
  'Setup pending': 'text-attention',
  Reconnect: 'text-attention',
}
