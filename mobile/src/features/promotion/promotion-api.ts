/** Class promotion's calls: a class's review, the school's rules, parents' requests, and a learner's own standing. */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { useFreshInFront } from '@/lib/api/fresh-in-front';
import { useIntentKey } from '@/lib/api/use-submit';

import type { Kind, LaterChecks, Overview, ParentRequest, Review, Rules, RulesInput, Standing, Work } from './promotion';

const KEY = ['promotion'] as const;
const wordsOf = (error: unknown, fallback: string): string => (error as { detail?: string } | undefined)?.detail ?? fallback;
const NOT_SAVED = 'Not saved. Check your connection and try again.';

function take<T>(answer: { data?: T; error?: unknown }, fallback: string): T {
  if (answer.error || answer.data === undefined) throw new Error(wordsOf(answer.error, fallback));
  return answer.data;
}

export function usePromotionOverview(school: number, enabled = true) {
  return useFreshInFront(useQuery({
    queryKey: [...KEY, 'overview', school],
    queryFn: async (): Promise<Overview> => take(await api.GET('/api/v1/schools/{school}/promotion/', { params: { path: { school } } }), 'Could not load the promotion reviews.'),
    enabled: enabled && school > 0,
  }));
}

export function usePromotionReview(school: number, classId: number) {
  return useQuery({
    queryKey: [...KEY, 'review', school, classId],
    queryFn: async (): Promise<Review> => take(await api.GET('/api/v1/schools/{school}/promotion/classes/{class}/', { params: { path: { school, class: classId } } }), 'Could not load this class’s promotion review.'),
    enabled: classId > 0,
  });
}

export function useStudyFor(school: number, classId: number, learner: number) {
  return useQuery({
    queryKey: [...KEY, 'study', school, classId, learner],
    queryFn: async (): Promise<readonly Work[]> =>
      take(await api.GET('/api/v1/schools/{school}/promotion/classes/{class}/learners/{learner}/study/', { params: { path: { school, class: classId, learner } } }), 'Could not load what to study.').steps,
    enabled: learner > 0,
  });
}

export interface Recommendation {
  readonly learner_id: number;
  readonly recommend: Kind;
  readonly reason: string;
}

/** What a class teacher and the Director of Studies do with a class's review. Each rejects with the server's words. */
export function useReviewActions(school: number, classId: number) {
  const client = useQueryClient();
  const path = { school, class: classId };
  const keep = async (review: Review) => {
    client.setQueryData([...KEY, 'review', school, classId], review);
    await client.invalidateQueries({ queryKey: [...KEY, 'overview', school] });
  };
  return {
    save: async (learners: readonly Recommendation[]): Promise<void> => keep(take(await api.PUT('/api/v1/schools/{school}/promotion/classes/{class}/recommendations/', { params: { path }, body: { learners: [...learners] } }), NOT_SAVED)),
    step: async (step: 'send' | 'agree' | 'return', note = ''): Promise<void> => {
      await keep(take(await api.POST('/api/v1/schools/{school}/promotion/classes/{class}/steps/', { params: { path }, body: { step, note } }), NOT_SAVED));
      await client.invalidateQueries({ queryKey: ['school', school] });
    },
  };
}

const CRITERION = 'Your next marked work on this shows it.';

/** Sets the study for one learner, a recommendation for each, as the teacher's own. Rejects at the first refused. */
export function useSetStudy(school: number, classId: number) {
  const client = useQueryClient();
  const intent = useIntentKey();
  return async (learner: number, work: readonly Work[]): Promise<void> => {
    for (const w of work) {
      const kind = w.kind === 'integration' ? 'activity' : w.kind;
      const body = {
        learners: [learner], subject: w.subject, skill: w.skill, goal: w.skill, criterion: CRITERION, purpose: 'support' as const, required: false,
        ...(w.outcome_id ? { competency_id: w.outcome_id } : {}),
        resource: { kind: kind as 'exercise', ref: w.ref }, effort_minutes: w.minutes,
      };
      const { error } = await api.POST('/api/v1/teacher/study-recommendations/', { params: { header: { 'Idempotency-Key': intent.keyFor({ learner, ref: w.ref }) } }, body });
      if (error) throw new Error(wordsOf(error, NOT_SAVED));
      intent.sent();
    }
    await client.invalidateQueries({ queryKey: [...KEY, 'study', school, classId, learner] });
  };
}

export function usePromotionRules(school: number, level: number) {
  return useQuery({
    queryKey: [...KEY, 'rules', school, level],
    queryFn: async (): Promise<Rules> => take(await api.GET('/api/v1/schools/{school}/promotion/rules/{level}/', { params: { path: { school, level } } }), 'Could not load the promotion rules.'),
    enabled: level > 0,
  });
}

export function useSaveRules(school: number) {
  const client = useQueryClient();
  return async (level: number, body: RulesInput): Promise<void> => {
    take(await api.PUT('/api/v1/schools/{school}/promotion/rules/{level}/', { params: { path: { school, level } }, body }), NOT_SAVED);
    await client.invalidateQueries({ queryKey: KEY });
  };
}

/** When the school's learners are asked to show a skill again. */
export function useLaterChecks(school: number) {
  return useQuery({
    queryKey: [...KEY, 'later', school],
    queryFn: async (): Promise<LaterChecks> => take(await api.GET('/api/v1/schools/{school}/later-checks/', { params: { path: { school } } }), 'Could not load the later checks.'),
  });
}

export function useSaveLaterChecks(school: number) {
  const client = useQueryClient();
  return async (body: Pick<LaterChecks, 'days' | 'end_of_term'>): Promise<void> => {
    const saved = take(await api.PUT('/api/v1/schools/{school}/later-checks/', { params: { path: { school } }, body }), NOT_SAVED);
    client.setQueryData([...KEY, 'later', school], saved);
  };
}

export function useReviewRequests(school: number) {
  return useFreshInFront(useQuery({
    queryKey: [...KEY, 'requests', school],
    queryFn: async (): Promise<readonly ParentRequest[]> => take(await api.GET('/api/v1/schools/{school}/promotion/review-requests/', { params: { path: { school } } }), 'Could not load parents’ requests.').requests,
  }));
}

export function useAnswerRequest(school: number) {
  const client = useQueryClient();
  return async (request: number, answer: string): Promise<void> => {
    take(await api.PUT('/api/v1/schools/{school}/promotion/review-requests/{request}/', { params: { path: { school, request } }, body: { answer } }), NOT_SAVED);
    await client.invalidateQueries({ queryKey: KEY });
  };
}

/** Where a learner stands: the signed-in learner's own, or a child's for their parent. Null where they have no class yet. */
export function useStanding(child?: number) {
  return useFreshInFront(useQuery({
    queryKey: [...KEY, 'standing', child ?? 'own'],
    queryFn: async (): Promise<Standing | null> => {
      const answer = child ? await api.GET('/api/v1/learners/{id}/promotion/', { params: { path: { id: child } } }) : await api.GET('/api/v1/learner/promotion/');
      if (answer.error && (answer.error as { code?: string }).code === 'no_class') return null;
      return take(answer, 'Could not load promotion readiness.');
    },
  }));
}

export function useAskReview(child: number) {
  const client = useQueryClient();
  return async (reason: string): Promise<void> => {
    take(await api.POST('/api/v1/learners/{id}/promotion/review-request/', { params: { path: { id: child } }, body: { reason } }), 'Not sent. Check your connection and try again.');
    await client.invalidateQueries({ queryKey: [...KEY, 'standing', child] });
  };
}
