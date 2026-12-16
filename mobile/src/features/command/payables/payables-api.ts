/**
 * Maple's teacher payables register, for its admins: the page (GET /api/v1/command/teacher-payables/) and what an
 * admin does on it: record an earning, adjust earnings, pay a teacher out, open and resolve disputes, clear a hold,
 * release a reserve, and pay a batch (above the limit it waits until the second approver it names confirms or
 * rejects it). Each answers with the API's refusal, if any, in its own words, and reloads the
 * register when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { BatchOutcome, PayableLine, PayableOutcome, PayablesLive } from '@/features/command/finance/PayablesViews';
import { api } from '@/lib/api/client';

import { awaitingPayout } from './payables-data';

const KEY = ['command', 'teacher-payables'] as const;
const LOAD_FAILED = 'Could not load the teacher payables register.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useTeacherPayables() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/teacher-payables/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export type PayableActions = Omit<PayablesLive, 'exportRows'>;

type Answer<T> = Promise<{ data?: T; error?: unknown; response: Response }>;

export function usePayableActions(): PayableActions {
  const client = useQueryClient();
  return useMemo<PayableActions>(() => {
    const one = async (answer: Answer<{ journal: PayableOutcome['journal'] }>): Promise<PayableOutcome> => {
      try {
        const { data, error, response } = await answer;
        if (error || !response.ok || !data) return { error: problem(error) };
        await client.invalidateQueries({ queryKey: KEY });
        return { journal: data.journal };
      } catch {
        return { error: SEND_FAILED };
      }
    };
    const path = (t: PayableLine) => ({ params: { path: { id: t.apiId ?? 0 } } });
    return {
      earning: (t, amount) => one(api.POST('/api/v1/command/teacher-payables/{id}/earnings/', { ...path(t), body: { amount_ugx: amount } })),
      adjust: (t, amount, reason) => one(api.POST('/api/v1/command/teacher-payables/{id}/adjustments/', { ...path(t), body: { amount_ugx: amount, reason } })),
      payout: (t, amount) => one(api.POST('/api/v1/command/teacher-payables/{id}/payouts/', { ...path(t), body: { amount_ugx: amount } })),
      dispute: (t, amount) => one(api.POST('/api/v1/command/teacher-payables/{id}/disputes/', { ...path(t), body: { amount_ugx: amount } })),
      resolve: (t, teacherWins) => one(api.POST('/api/v1/command/teacher-payables/{id}/disputes/resolve/', { ...path(t), body: { teacher_wins: teacherWins } })),
      clearHold: (t) => one(api.POST('/api/v1/command/teacher-payables/{id}/hold/clear/', path(t))),
      releaseReserve: (t, amount) => one(api.POST('/api/v1/command/teacher-payables/{id}/reserve/release/', { ...path(t), body: { amount_ugx: amount } })),
      payBatch: async (p): Promise<BatchOutcome> => {
        try {
          const teachers = p.teachers ? p.teachers.map((t) => t.apiId ?? 0) : [];
          const { data, error, response } = await api.POST('/api/v1/command/teacher-payables/payouts/', {
            body: { teachers, channel: p.channel, second_approver: p.second, ...(p.batch ? { batch: p.batch } : {}) },
          });
          if (error || !response.ok || !data) return { error: problem(error) };
          await client.invalidateQueries({ queryKey: KEY });
          return { paid: data.paid_ugx, teachers: data.paid_teachers, ...(data.awaiting ? { awaiting: awaitingPayout(data.awaiting) } : {}) };
        } catch {
          return { error: SEND_FAILED };
        }
      },
      decideBatch: async (a, confirm): Promise<BatchOutcome> => {
        try {
          const path = { params: { path: { cid: a.id } } };
          const { data, error, response } = await (confirm
            ? api.POST('/api/v1/command/teacher-payables/payouts/awaiting/{cid}/confirm/', path)
            : api.POST('/api/v1/command/teacher-payables/payouts/awaiting/{cid}/reject/', path));
          if (error || !response.ok || !data) return { error: problem(error) };
          await client.invalidateQueries({ queryKey: KEY });
          return { paid: data.paid_ugx, teachers: data.paid_teachers };
        } catch {
          return { error: SEND_FAILED };
        }
      },
    };
  }, [client]);
}
