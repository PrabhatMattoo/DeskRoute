import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { failureMessage, failureStatus, isRefusal } from './request-failure'

declare module '@tanstack/react-query' {
  interface Register {
    /** For a form that shows its own failure beside the field. */
    mutationMeta: { showsFailure?: boolean }
  }
}

/** A full page load, so nothing the last person saw stays in memory. */
export function openSignIn() {
  window.location.assign('/sign-in')
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (err) => {
      if (failureStatus(err) === 401) openSignIn()
    },
  }),
  mutationCache: new MutationCache({
    onError: (err, _variables, _result, { meta }) => {
      if (failureStatus(err) === 401) openSignIn()
      else if (!meta?.showsFailure) toast.error(failureMessage(err))
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      retry: (failures, err) => failures < 2 && !isRefusal(err),
      // A page with nothing to show gives way to the error page. One that has data keeps it.
      throwOnError: (_err, query) => query.state.data === undefined,
    },
  },
})
