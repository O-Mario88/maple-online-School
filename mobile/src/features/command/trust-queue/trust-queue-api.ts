/**
 * Maple's teacher verification queue, for its admins: the queue (GET /api/v1/command/trust-queue/) and what an admin
 * does on it: decide an application, approve the ticked ones, take one on or note something on it. Applications made
 * on Maple (ref TA-<account>) are approved and declined on their own record (/api/v1/teacher-applications/), which
 * tells the applicant in their inbox. Each answers with the API's refusal, if any, in its own words, and reloads the
 * queue when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { Action } from '@/features/command/logic/trust';
import type { QueueRow, TrustQueueLive } from '@/features/command/views/TrustQueueViews';
import { api, API_URL } from '@/lib/api/client';

const KEY = ['command', 'trust-queue'] as const;
const LOAD_FAILED = 'Could not load the verification queue.';
const SEND_FAILED = 'That didn’t go through. Please try again.';
const MAPLE_REF = /^TA-(\d+)$/;

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

/** The account behind an application made on Maple, or nothing for a screened one. */
export const mapleUser = (ref: string): number | null => {
  const m = MAPLE_REF.exec(ref);
  return m ? Number(m[1]) : null;
};

export function useTrustQueuePage() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/trust-queue/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

/** What each decision did, as the queue says it once the API has it. */
const SAID: Readonly<Record<Action, (name: string) => string>> = {
  approve: (n) => `${n} approved. The decision and your name are in the audit trail.`,
  reject: (n) => `${n} rejected. Your reason is in the audit trail.`,
  block: (n) => `${n} blocked. They can't reapply without an appeal.`,
  requestInfo: (n) => `The request for more information from ${n} is recorded in the audit trail.`,
  escalate: (n) => `${n} escalated to the Safeguarding Team.`,
};

/** Approves or declines an application made on Maple on its own record; null for any other decision. */
export async function decideMaple(user: number, a: Pick<QueueRow, 'name'>, action: Action, note?: string): Promise<{ error?: string; said?: string } | null> {
  if (action === 'approve') {
    const { error, response } = await api.POST('/api/v1/teacher-applications/{user}/approve/', { params: { path: { user } } });
    return error || !response.ok ? { error: problem(error) } : { said: `${a.name} approved. They're now a verified teacher and Maple told them in their inbox.` };
  }
  if (action === 'reject') {
    const { error, response } = await api.POST('/api/v1/teacher-applications/{user}/decline/', { params: { path: { user } }, body: { reason: note ?? '' } });
    return error || !response.ok ? { error: problem(error) } : { said: `${a.name} declined. Maple told them your reason in their inbox.` };
  }
  return null;
}

export type TrustQueueActions = Pick<TrustQueueLive, 'decide' | 'approve' | 'assign' | 'note'>;

export function useTrustQueueActions(): TrustQueueActions {
  const client = useQueryClient();
  return useMemo<TrustQueueActions>(() => {
    const reload = () => client.invalidateQueries({ queryKey: KEY });
    return {
      decide: async (a, action, note) => {
        try {
          const user = mapleUser(a.id);
          const maple = user === null ? null : await decideMaple(user, a, action, note);
          if (maple) {
            if (!maple.error) await reload();
            return maple;
          }
          const { error, response } = await api.POST('/api/v1/command/trust-queue/{ref}/decide/', { params: { path: { ref: a.id } }, body: { action, note } });
          if (error || !response.ok) return { error: problem(error) };
          await reload();
          return { said: SAID[action](a.name) };
        } catch {
          return { error: SEND_FAILED };
        }
      },
      approve: async (refs) => {
        try {
          const { data, error, response } = await api.POST('/api/v1/command/trust-queue/approve/', { body: { refs: [...refs] } });
          if (error || !response.ok || !data) return problem(error);
          await reload();
          const skipped = data.skipped.length ? ` ${data.skipped.length} skipped: they have open checks or were made on Maple, and need a person to look.` : '';
          return `${data.approved.length} approved.${skipped}`;
        } catch {
          return SEND_FAILED;
        }
      },
      assign: async (ref) => {
        try {
          const { error, response } = await api.POST('/api/v1/command/trust-queue/{ref}/assign/', { params: { path: { ref } } });
          if (error || !response.ok) return problem(error);
          await reload();
          return undefined;
        } catch {
          return SEND_FAILED;
        }
      },
      note: async (ref, note) => {
        try {
          const { error, response } = await api.POST('/api/v1/command/trust-queue/{ref}/notes/', { params: { path: { ref } }, body: { note } });
          if (error || !response.ok) return problem(error);
          await reload();
          return undefined;
        } catch {
          return SEND_FAILED;
        }
      },
    };
  }, [client]);
}

/**
 * The signed link to a paper sent with an application made on Maple, in the order the queue lists them. Maple keeps
 * that it was opened: an application is approved only once its ID and certificates have been.
 */
export async function mapleDocumentLink(user: number, index: number): Promise<string | null> {
  const { data, error } = await api.GET('/api/v1/teacher-applications/{user}/', { params: { path: { user } } });
  const id = data?.documents[index]?.id;
  if (error || !id) return null;
  const opened = await api.POST('/api/v1/teacher-applications/{user}/documents/{id}/open/', { params: { path: { user, id } } });
  return opened.data ? `${API_URL}${opened.data.url}` : null;
}
