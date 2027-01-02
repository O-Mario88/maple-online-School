/**
 * The marking workspace for one activity on real data: the class's submissions and the open learner's work are read
 * from the Go API and drawn through marking-live.ts. Each action settles when the server has answered and rejects
 * with the server's own words, which the page shows; nothing is shown as marked before then.
 */
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import { API_URL } from '@/lib/api/client';
import { csv } from '@/lib/files/csv';
import { saveCsv } from '@/lib/files/save-csv';

import { activityKey, openResults } from '../results/results-place';
import { planKey, queueKey, useClassQueue, useFollowUpPlan, useIndependence, useLearnerWork, useMarkingWrites, workKey } from './marking-api';
import { type ApiAttempt, type ApiPlanView, type ApiQueue, assessmentBody, correctionBody, decisionCode, followUpsAlone, followUpStatus, improvementFollowUp, lineRef, markingFits, planBody, planRef, queueOf, sessionSquad, viewOf } from './marking-live';
import { cancelRule, type MarkingActions, type MarkingView, nextMark, statusOf } from './marking-page';

export type LiveMarking =
  | { readonly state: 'loading' }
  | { readonly state: 'failed'; readonly message: string; readonly retry: () => void }
  /** Work this page does not mark: a project, a practical, or work assessed by level alone. */
  | { readonly state: 'elsewhere' }
  | { readonly state: 'ready'; readonly view: MarkingView; readonly actions: MarkingActions };

const WAITING: readonly string[] = ['awaiting', 'ai_ready', 'resubmitted'];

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
  // A follow-up is planned from assessed work, and never from work that is itself a follow-up.
  const plannable = work.data?.id === attemptId && work.data?.status === 'assessed' && !work.data.follow_up_of;
  const plan = useFollowUpPlan(plannable ? attemptId : null);
  const measures = useIndependence(work.data?.id === attemptId ? attemptId : null);
  const writes = useMarkingWrites(activity);
  const client = useQueryClient();
  const assessIt = writes.assess.mutateAsync;
  const correctIt = writes.correct.mutateAsync;
  const markIt = writes.markLine.mutateAsync;
  const commentIt = writes.commentLine.mutateAsync;
  const cancelIt = writes.cancelFollowUp.mutateAsync;
  const savePlanIt = writes.savePlan.mutateAsync;
  const schedulePlanIt = writes.schedulePlan.mutateAsync;
  const cancelPlanIt = writes.cancelPlan.mutateAsync;
  const movePlanItemIt = writes.movePlanItem.mutateAsync;
  const moveFollowUpIt = writes.moveFollowUp.mutateAsync;
  const decideIt = writes.decide.mutateAsync;
  const suggestIt = writes.suggest.mutate;

  // Work that waits to be marked is asked about once, as the teacher opens it, and the queue is read again when the
  // suggestion is ready so the learner's row says so.
  const opened = work.data?.id === attemptId ? work.data : undefined;
  const toAsk = queue?.assistant && opened?.status === 'submitted' && !opened.suggestion ? opened.id : null;
  useEffect(() => {
    if (toAsk !== null) suggestIt(toAsk);
  }, [toAsk, suggestIt]);
  const ready = opened?.suggestion?.status === 'ready' ? opened.suggestion.id : null;
  useEffect(() => {
    if (ready !== null) void client.invalidateQueries({ queryKey: queueKey(activity) });
  }, [ready, activity, client]);
  const feedbackDraft = opened?.status === 'submitted' ? (opened.suggestion?.suggestion?.feedback ?? '') : '';

  const actions = useMemo<MarkingActions>(() => {
    /** The open work as the server last answered it: every action reads it fresh, so one never sends another's stale copy. */
    const latest = (): ApiAttempt => {
      const now = attemptId === null ? undefined : client.getQueryData<ApiAttempt>(workKey(attemptId));
      if (!now) throw new Error('Could not load this work.');
      return now;
    };
    /** What the server last said fits the gap, with the draft it keeps. */
    const fits = (): ApiPlanView => {
      const now = attemptId === null ? undefined : client.getQueryData<ApiPlanView>(planKey(attemptId));
      if (!now) throw new Error('Could not load what fits this learner’s gap.');
      return now;
    };
    /** The plan a row of the Follow-up card belongs to. */
    const planOfRow = (): number => {
      const standing = latest().follow_up_plan;
      if (!standing) throw new Error('That follow-up is no longer part of a plan. Reload the page.');
      return standing.id;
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
      schedule: async (input) => {
        const view = fits();
        await schedulePlanIt({ attempt: latest().id, body: planBody(input, view) });
        // A session needs a time and a question: the squads page opens its form on this squad.
        const squad = sessionSquad(input, view);
        if (squad) router.push({ pathname: '/teach/squads', params: { tab: 'live', plan: squad } });
      },
      saveDraft: async (input) => {
        await savePlanIt({ attempt: latest().id, body: planBody(input, fits()) });
      },
      reschedule: async (id, due) => {
        const ref = planRef(id);
        if (ref === null) await moveFollowUpIt({ followUp: Number(id), on: due });
        else await movePlanItemIt({ plan: planOfRow(), ref, on: due });
      },
      cancel: async (id, { reason, scope }) => {
        const ref = planRef(id);
        if (scope === 'one') {
          if (ref === null) await cancelIt({ followUp: Number(id), reason });
          else await cancelPlanIt({ plan: planOfRow(), reason, ref });
          return;
        }
        // Everything still outstanding: the plan that stands, then each follow-up scheduled on its own that can
        // still be cancelled. What is done or handed in stays.
        const standing = latest().follow_up_plan;
        if (standing?.status === 'scheduled') await cancelPlanIt({ plan: standing.id, reason });
        for (const f of followUpsAlone(latest()).filter((x) => cancelRule(followUpStatus(x)).can)) await cancelIt({ followUp: f.id, reason });
      },
      exportResults: queue
        ? () => saveCsv(`${queue.activity.title}-results.csv`, csv([['Learner', 'Status', 'Score', 'Out of'], ...queueOf(queue, API_URL).map((r) => [r.name, statusOf(r.status).label, r.score ?? '', r.max])]))
        : null,
      openResults: queue && queueOf(queue, API_URL).some((r) => r.submitted) ? () => openResults('activities', activityKey(queue.activity.id)) : null,
      draftFeedback: feedbackDraft ? async () => feedbackDraft : null,
      decide: async (decision) => {
        const followUp = improvementFollowUp(latest());
        if (!followUp) throw new Error('There is no assessed follow-up to decide from. Reload the page.');
        await decideIt({ followUp: followUp.id, decision: decisionCode(decision) });
      },
    };
  }, [attemptId, client, queue, feedbackDraft, assessIt, correctIt, markIt, commentIt, cancelIt, savePlanIt, schedulePlanIt, cancelPlanIt, movePlanItemIt, moveFollowUpIt, decideIt]);

  if (read.isPending) return { state: 'loading' };
  if (read.error || !queue) return { state: 'failed', message: read.error?.message ?? 'Could not load this activity’s submissions.', retry: () => void read.refetch() };
  if (!markingFits(queue.activity)) return { state: 'elsewhere' };
  return { state: 'ready', view: viewOf(queue, open, work.data ?? null, API_URL, plan.data ?? null, measures.data ?? null), actions };
}
