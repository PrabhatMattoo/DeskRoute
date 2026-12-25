import { useQueryClient } from '@tanstack/react-query'
import { keys } from '@/lib/queries'

/** Home counts the questions, so its figures refresh with the list. */
export function useRefreshQuestions() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.questionsAll }),
      qc.invalidateQueries({ queryKey: keys.metricsAll }),
    ])
}
