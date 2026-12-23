import { hc } from 'hono/client'
import type { AppRoutes } from '@api/routes'

/** Relative, since the dashboard and the API share one address. */
export const client = hc<AppRoutes>('/api')
