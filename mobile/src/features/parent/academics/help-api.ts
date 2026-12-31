/** The study a teacher set for the child, as a parent helps with it, and what the parent says about it. */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { useIntentKey } from '@/lib/api/use-submit';

import type { ApiSupport } from './help-data';

export type HelpAction = 'schedule' | 'tried' | 'request_help';
export interface HelpWords {
  readonly note?: string;
  readonly scheduled_for?: string;
}

const helpKey = (learnerId: number) => ['family', 'study-support', learnerId] as const;

const wordsOf = (error: unknown, fallback: string): Error => new Error((error as { detail?: string } | undefined)?.detail ?? fallback);

export function useStudyHelp(learnerId: number) {
  return useQuery({
    queryKey: helpKey(learnerId),
    queryFn: async (): Promise<readonly ApiSupport[]> => {
      const { data, error } = await api.GET('/api/v1/parent/children/{id}/study-support/', { params: { path: { id: learnerId } } });
      if (error || !data) throw wordsOf(error, 'Could not load how you can help.');
      return data.results;
    },
  });
}

/** Sends what the parent did, and reads the list again; rejects with the server's own words. */
export function useHelpAction(learnerId: number) {
  const queries = useQueryClient();
  const intent = useIntentKey();
  return async (rec: number, action: HelpAction, body: HelpWords = {}): Promise<void> => {
    const key = intent.keyFor({ rec, action, body });
    const { error } = await api.POST('/api/v1/parent/children/{id}/study-support/{rec}/{action}/', {
      params: { path: { id: learnerId, rec, action }, header: { 'Idempotency-Key': key } },
      body,
    });
    if (error) throw wordsOf(error, 'Could not send that. Try again.');
    intent.sent();
    await queries.invalidateQueries({ queryKey: helpKey(learnerId) });
  };
}
