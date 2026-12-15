/**
 * Maple's own bills, for its admins: the list with its figures (GET /api/v1/command/expenses/), and recording,
 * approving, paying and rejecting a bill. Each action answers with the API's refusal in its own words, or with the
 * bill as it now stands in the design's shape, and reloads the page when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import type { ExpenseOutcome, ExpensesLive, NewBill } from '@/features/command/finance/ExpensesViews';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import { billOf } from './expenses-data';

type Bill = components['schemas']['MapleExpense'];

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

export type ExpenseActions = Omit<ExpensesLive, 'exportRows'>;

export function useExpenseActions(): ExpenseActions {
  const client = useQueryClient();
  const done = async (answer: Promise<{ data?: Bill; error?: unknown; response: Response }>): Promise<ExpenseOutcome> => {
    try {
      const { data, error, response } = await answer;
      if (error || !response.ok || !data) return { error: problem(error) };
      await client.invalidateQueries({ queryKey: KEY });
      return { expense: billOf(data) };
    } catch {
      return { error: SEND_FAILED };
    }
  };
  const path = (ref: string) => ({ params: { path: { ref } } });
  return {
    record: (b: NewBill) =>
      done(api.POST('/api/v1/command/expenses/', { body: { description: b.description, category: b.category, vendor: b.vendor, cost_centre: b.costCentre, amount_ugx: b.amount, due_on: b.due, receipt: b.receipt } })),
    approve: (ref) => done(api.POST('/api/v1/command/expenses/{ref}/approve/', path(ref))),
    pay: (ref, method) => done(api.POST('/api/v1/command/expenses/{ref}/pay/', { ...path(ref), body: { method } })),
    reject: (ref, reason) => done(api.POST('/api/v1/command/expenses/{ref}/reject/', { ...path(ref), body: { reason } })),
  };
}
