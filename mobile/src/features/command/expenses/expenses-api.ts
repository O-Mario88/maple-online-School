/**
 * Maple's own bills, for its admins: the list with its figures (GET /api/v1/command/expenses/), and recording,
 * approving, paying and rejecting a bill. Each action answers with the API's refusal, if any, in its own words, and
 * reloads the list when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type NewBill = components['schemas']['MapleExpenseNew'];

const KEY = ['command', 'expenses'] as const;
const LOAD_FAILED = 'Could not load Maple’s expenses.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useMapleExpenses() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/expenses/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

/** What an admin does to a bill; each resolves to the refusal to show, or nothing when it went through. */
export interface ExpenseActions {
  record: (bill: NewBill) => Promise<string | undefined>;
  approve: (ref: string) => Promise<string | undefined>;
  pay: (ref: string) => Promise<string | undefined>;
  reject: (ref: string, reason: string) => Promise<string | undefined>;
}

export function useExpenseActions(): ExpenseActions {
  const client = useQueryClient();
  const done = async (answer: Promise<{ error?: unknown; response: Response }>) => {
    try {
      const { error, response } = await answer;
      if (error || !response.ok) return problem(error);
    } catch {
      return SEND_FAILED;
    }
    await client.invalidateQueries({ queryKey: KEY });
    return undefined;
  };
  const path = (ref: string) => ({ params: { path: { ref } } });
  return {
    record: (bill) => done(api.POST('/api/v1/command/expenses/', { body: bill })),
    approve: (ref) => done(api.POST('/api/v1/command/expenses/{ref}/approve/', path(ref))),
    pay: (ref) => done(api.POST('/api/v1/command/expenses/{ref}/pay/', path(ref))),
    reject: (ref, reason) => done(api.POST('/api/v1/command/expenses/{ref}/reject/', { ...path(ref), body: { reason } })),
  };
}
