/**
 * Maple's Trust & Safety hub, for its admins: the hub (GET /api/v1/command/trust/) and what an admin does on it:
 * decide an application or a case, take an application on or note something on it. Applications made on Maple (ref
 * TA-<account>) are approved and declined on their own record, which tells the applicant in their inbox; Hide Content
 * and Dismiss Report on a School Network post go through the network's own moderation. Each answers with the API's
 * refusal, if any, in its own words, and reloads the hub when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { Action, CaseAction } from '@/features/command/logic/trust';
import { decideMaple, mapleUser } from '@/features/command/trust-queue/trust-queue-api';
import type { TrustHubLive } from '@/features/command/views/TrustHubViews';
import { api } from '@/lib/api/client';
import type { HubCase } from '@/mock/command-center/trust';

import { networkDecision } from '@/features/command/logic/trust';

const KEY = ['command', 'trust-hub'] as const;
const LOAD_FAILED = 'Could not load Trust & Safety.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useTrustHubPage() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/trust/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

/** What each application decision did, as the hub says it once the API has it. */
const SAID: Readonly<Record<Action, (name: string) => string>> = {
  approve: (n) => `${n} approved. The decision and your name are in the audit trail.`,
  reject: (n) => `${n} rejected. Your reason is in the audit trail.`,
  block: (n) => `${n} blocked. They can't reapply without an appeal.`,
  requestInfo: (n) => `The request for more information from ${n} is recorded in the audit trail.`,
  escalate: (n) => `${n} escalated to the Safeguarding Team.`,
};

/** What each case decision did. */
const CASE_SAID: Readonly<Record<CaseAction, string>> = {
  remove: 'removed. The owner is notified.',
  fix: 'sent back to the owner to fix.',
  dismiss: 'dismissed.',
  resolve: 'resolved.',
  escalate: 'escalated. The lead is paged now.',
  restrict: 'restricted. The owner is notified.',
  uphold: 'decision upheld.',
  overturn: 'decision overturned.',
  requestInfo: 'more information requested from the owner.',
};

export type TrustHubActions = Pick<TrustHubLive, 'decide' | 'decideCase' | 'assign' | 'note'>;

/** A School Network post's moderation: Hide Content removes it, Dismiss Report publishes it again. */
async function moderatePost(c: HubCase, postId: number, decision: 'remove' | 'publish') {
  const { error, response } = await api.POST('/api/v1/network/posts/{id}/moderate/', { params: { path: { id: postId } }, body: { decision } });
  if (error || !response.ok) return { error: problem(error) };
  return { said: decision === 'remove' ? `${c.id}: the post is hidden from the School Network.` : `${c.id}: the report is dismissed and the post stays up.` };
}

export function useTrustHubActions(postOf: (ref: string) => number | null): TrustHubActions {
  const client = useQueryClient();
  return useMemo<TrustHubActions>(() => {
    const reload = () => client.invalidateQueries({ queryKey: KEY });
    const post = async (send: () => Promise<{ error?: unknown; response: Response }>) => {
      try {
        const { error, response } = await send();
        if (error || !response.ok) return problem(error);
        await reload();
        return undefined;
      } catch {
        return SEND_FAILED;
      }
    };
    return {
      decide: async (a, action, note) => {
        try {
          const user = mapleUser(a.id);
          const maple = user === null ? null : await decideMaple(user, a, action, note);
          if (maple) {
            if (!maple.error) await reload();
            return maple;
          }
          const { error, response } = await api.POST('/api/v1/command/trust/applications/{ref}/decide/', { params: { path: { ref: a.id } }, body: { action, note } });
          if (error || !response.ok) return { error: problem(error) };
          await reload();
          return { said: SAID[action](a.name) };
        } catch {
          return { error: SEND_FAILED };
        }
      },
      decideCase: async (c, action, note) => {
        try {
          const postId = postOf(c.id);
          const decision = networkDecision(action);
          if (postId !== null && decision) {
            const said = await moderatePost(c, postId, decision);
            if (!said.error) await reload();
            return said;
          }
          const { error, response } = await api.POST('/api/v1/command/trust/cases/{ref}/decide/', { params: { path: { ref: c.id } }, body: { action, note } });
          if (error || !response.ok) return { error: problem(error) };
          await reload();
          return { said: `${c.id}: ${CASE_SAID[action]}` };
        } catch {
          return { error: SEND_FAILED };
        }
      },
      assign: (ref) => post(() => api.POST('/api/v1/command/trust/applications/{ref}/assign/', { params: { path: { ref } } })),
      note: (ref, note) => post(() => api.POST('/api/v1/command/trust/applications/{ref}/notes/', { params: { path: { ref } }, body: { note } })),
    };
  }, [client, postOf]);
}
