/**
 * The marking workspace for one activity on real data: the class's submissions and the open learner's work are read
 * from the Go API and drawn through marking-live.ts. Each action settles when the server has answered and rejects
 * with the server's own words, which the page shows; nothing is shown as marked before then.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { API_URL } from '@/lib/api/client';
import { csv } from '@/lib/files/csv';
import { saveCsv } from '@/lib/files/save-csv';

import { useClassQueue, useLearnerWork, useMarkingWrites, workKey } from './marking-api';
import { type ApiAttempt, type ApiQueue, assessmentBody, correctionBody, followUpStatus, lineRef, markingFits, queueOf, viewOf } from './marking-live';
import { cancelRule, type MarkingActions, type MarkingView, nextMark, statusOf } from './marking-page';

export type LiveMarking =
  | { readonly state: 'loading' }
  | { readonly state: 'failed'; readonly message: string; readonly retry: () => void }
  /** Work this page does not mark: a project, a practical, or work assessed by level alone. */
  | { readonly state: 'elsewhere' }
  | { readonly state: 'ready'; readonly view: MarkingView; readonly actions: MarkingActions };

const WAITING: readonly string[] = ['awaiting', 'resubmitted'];
const NOT_YET = 'This is not available yet.';

/** Who the page opens on: the first learner whose work waits to be marked, else the first with work, else the first. */
function firstToOpen(queue: ApiQueue): string | null {
  const rows = queue.results;
  const row = rows.find((r) => WAITING.includes(r.status)) ?? rows.find((r) => r.attempt_id) ?? rows[0];
  return row ? String(row.learner) : null;
}

export function useLiveMarking(activity: number, startLearner?: string): LiveMarking {
  const read = useClassQueue(activity);
  const [chosen, setChosen] = useState<string | null>(startLearner ?? null);
  const queue = read.data ?? null;
  const known = queue?.results.some((r) => String(r.learner) === chosen) ?? false;
  const open = queue ? (known ? chosen : firstToOpen(queue)) : null;
  const attemptId = queue?.results.find((r) => String(r.learner) === open)?.attempt_id ?? null;
  const work = useLearnerWork(attemptId);
  const writes = useMarkingWrites(activity);
  const client = useQueryClient();
  const assessIt = writes.assess.mutateAsync;
  const correctIt = writes.correct.mutateAsync;
  const markIt = writes.markLine.mutateAsync;
  const commentIt = writes.commentLine.mutateAsync;
  const cancelIt = writes.cancelFollowUp.mutateAsync;

  const actions = useMemo<MarkingActions>(() => {
    /** The open work as the server last answered it: every action reads it fresh, so one never sends another's stale copy. */
    const latest = (): ApiAttempt => {
      const now = attemptId === null ? undefined : client.getQueryData<ApiAttempt>(workKey(attemptId));
      if (!now) throw new Error('Could not load this work.');
      return now;
    };
    const lineOf = (id: string) => {
      const ref = lineRef(id);
      const line = ref ? latest().working.find((l) => l.part === ref.part && l.line === ref.line) : undefined;
      if (!ref || !line) throw new Error('That line is not in the learner’s working.');
      return { ref, line };
    };
    return {
      open: setChosen,
      highlight: async (id) => {
        const { ref, line } = lineOf(id);
        await markIt({ attempt: latest().id, body: { ...ref, highlighted: !line.highlighted, mark: line.mark ?? null } });
      },
      mark: async (id) => {
        const { ref, line } = lineOf(id);
        await markIt({ attempt: latest().id, body: { ...ref, highlighted: line.highlighted, mark: nextMark(line.mark ?? null) } });
      },
      comment: async (id, text) => {
        const { ref } = lineOf(id);
        await commentIt({ attempt: latest().id, body: { ...ref, text } });
      },
      assess: async (input) => {
        await assessIt({ attempt: latest().id, body: assessmentBody(latest(), input) });
      },
      correct: async (input) => {
        await correctIt({ attempt: latest().id, body: correctionBody(latest(), input) });
      },
      // The follow-up plan and moving a follow-up's day are not on the API yet; the page is not served until they are.
      schedule: async () => {
        throw new Error(NOT_YET);
      },
      reschedule: async () => {
        throw new Error(NOT_YET);
      },
      cancel: async (id, { reason, scope }) => {
        // The whole plan is every follow-up of the work that can still be cancelled; what is done or handed in stays.
        const which = scope === 'plan' ? latest().follow_ups.filter((f) => cancelRule(followUpStatus(f)).can).map((f) => f.id) : [Number(id)];
        for (const followUp of which) await cancelIt({ followUp, reason });
      },
      exportResults: queue
        ? () => saveCsv(`${queue.activity.title}-results.csv`, csv([['Learner', 'Status', 'Score', 'Out of'], ...queueOf(queue, API_URL).map((r) => [r.name, statusOf(r.status).label, r.score ?? '', r.max])]))
        : null,
      draftFeedback: null,
      decide: null,
    };
  }, [attemptId, client, queue, assessIt, correctIt, markIt, commentIt, cancelIt]);

  if (read.isPending) return { state: 'loading' };
  if (read.error || !queue) return { state: 'failed', message: read.error?.message ?? 'Could not load this activity’s submissions.', retry: () => void read.refetch() };
  if (!markingFits(queue.activity)) return { state: 'elsewhere' };
  return { state: 'ready', view: viewOf(queue, open, work.data ?? null, API_URL), actions };
}
