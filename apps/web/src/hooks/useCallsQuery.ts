import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import type { CallOutcome } from '@/lib/api-types'
import { keys, fetchers } from '@/lib/queries'
import type { Period } from '@/lib/types'

const PAGE_SIZE = 25

export interface CallFilters {
  /** Part of a name, a number or a summary. */
  search?: string | undefined
  outcome?: CallOutcome | undefined
  period?: Period | undefined
}

export function useCallsQuery(filters: CallFilters) {
  return useInfiniteQuery({
    queryKey: [...keys.calls(), 'list', filters],
    queryFn: ({ pageParam }) =>
      fetchers.calls({ ...filters, limit: PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) =>
      lastPage.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    // The list stays while a search is typed, rather than flashing empty.
    placeholderData: keepPreviousData,
  })
}
