/**
 * Learners in your school (Rosters): the school's learners from the Go API, searched and filtered there, and what the
 * school does for one: puts them in a class, makes or takes away a sign-in badge. A badge's code and PIN are answered
 * once, so they are only ever held by the box that shows them.
 */
import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { saveFile } from '@/lib/files/save-file';
import { schoolDay } from '@/lib/format/dates';

import { learnerPlansKey, type LearnerPlans, type PlansCalls, plansCalls } from './learner-plans';

export type SchoolLearners = components['schemas']['SchoolLearners'];
export type SchoolLearner = components['schemas']['SchoolLearner'];
export type LearnerStream = components['schemas']['SchoolLearnerStream'];
export type Departure = components['schemas']['LearnerDeparture'];
export type NewBadge = components['schemas']['NewLearnerBadge'];

/** What the list shows: a search, a class (its id, "none" for no class yet, '' for all) and who is still at the school. */
export interface LearnersView {
  q: string;
  cls: string;
  status: 'active' | 'left';
}

/** A learner's place ending, as the box sends it. */
export interface Leaving {
  kind: Departure['kind'];
  newSchool: string;
  lastDay: string;
  reason: string;
}

/** An invitation as the box sends it. */
export interface Invite {
  email: string;
  stream: number;
  message: string;
}

/** What came of an action: null when it went through, or why it didn't. */
export type Refusal = string | null;

/** The list and what it does, on the API or, in design builds, on the sample. */
export interface LearnersDesk {
  page: SchoolLearners | null;
  failed: boolean;
  retry: () => void;
  /** Loads the next page under the ones shown; missing when there is no more. */
  more?: () => void;
  view: LearnersView;
  setView: (v: Partial<LearnersView>) => void;
  putInClass: (learner: number, stream: number, subjects: readonly number[]) => Promise<Refusal>;
  makeBadge: (learner: SchoolLearner) => Promise<NewBadge | string>;
  takeBadge: (learner: number) => Promise<Refusal>;
  /** Badges for learners with none, in the class shown or the whole school. What was made comes back even when it stopped early. */
  makeBadges: () => Promise<{ badges: readonly NewBadge[]; problem: Refusal }>;
  /** Asks a learner with a Maple account to join, and says whether a parent has to agree too. */
  invite: (to: Invite) => Promise<{ needs_parent: boolean } | string>;
  endLink: (link: number, reason: string) => Promise<Refusal>;
  leave: (learner: number, how: Leaving) => Promise<Departure | string>;
  /** Drops a last day to come, or takes back a learner who has left. */
  keep: (learner: number) => Promise<Refusal>;
  /** Saves the transfer letter. */
  letter: (learner: SchoolLearner) => Promise<Refusal>;
  /** The learner's own Maple plan, paid from their parent's phone. */
  plans: PlansCalls;
}

const SEND_FAILED = 'That didn’t go through. Please try again.';
const ALL: LearnersView = { q: '', cls: '', status: 'active' };
/** How long the search waits for the next letter before it asks. */
const TYPING_MS = 300;

export const learnersKey = (school: number) => ['school', school, 'learners'] as const;

const why = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

/** Runs a call: its data, or the words that say why not. */
async function sent<T>(call: () => Promise<{ data?: T; error?: unknown; response: Response }>): Promise<{ data: T | undefined; refused: Refusal }> {
  try {
    const { data, error, response } = await call();
    return error || !response.ok ? { data: undefined, refused: why(error) } : { data, refused: null };
  } catch {
    return { data: undefined, refused: SEND_FAILED };
  }
}

/** The pages loaded so far as one list, with the newest counts and classes. */
export function joined(pages: readonly SchoolLearners[]): SchoolLearners | null {
  const last = pages.at(-1);
  return last ? { ...last, learners: pages.flatMap((p) => p.learners) } : null;
}

export function useSchoolLearners(school: number): LearnersDesk {
  const client = useQueryClient();
  const [view, set] = useState<LearnersView>(ALL);
  const [q, setQ] = useState('');
  useEffect(() => {
    const wait = setTimeout(() => setQ(view.q.trim()), TYPING_MS);
    return () => clearTimeout(wait);
  }, [view.q]);
  const list = useInfiniteQuery({
    queryKey: [...learnersKey(school), q, view.cls, view.status],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const query = { page: pageParam, status: view.status, ...(q ? { q } : {}), ...(view.cls ? { class: view.cls } : {}) };
      const { data, error } = await api.GET('/api/v1/schools/{school}/learners/', { params: { path: { school }, query } });
      if (error || !data) throw new Error('Could not load the learners.');
      return data;
    },
    getNextPageParam: (p) => (p.page * p.page_size < p.count ? p.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
  const reload = () => client.invalidateQueries({ queryKey: learnersKey(school) });
  const plans = useMemo(() => plansCalls(school, () => void client.invalidateQueries({ queryKey: learnerPlansKey(school) })), [client, school]);
  const at = (learner: number) => ({ params: { path: { school, learner } } });
  return {
    page: joined(list.data?.pages ?? []),
    failed: list.isError,
    retry: () => void list.refetch(),
    more: list.hasNextPage && !list.isFetchingNextPage ? () => void list.fetchNextPage() : undefined,
    view,
    plans,
    setView: (v) => set((was) => ({ ...was, ...v })),
    putInClass: async (learner, stream, subjects) => {
      const { refused } = await sent(() => api.PUT('/api/v1/schools/{school}/learners/{learner}/class/', { ...at(learner), body: { stream_id: stream, subject_classes: [...subjects] } }));
      if (!refused) await reload();
      return refused;
    },
    makeBadge: async (learner) => {
      const { data, refused } = await sent(() => api.POST('/api/v1/schools/{school}/learners/{learner}/badge/', at(learner.id)));
      if (!data) return refused ?? SEND_FAILED;
      void reload();
      return { ...data, learner_id: learner.id, name: learner.name, class: learner.class };
    },
    takeBadge: async (learner) => {
      const { refused } = await sent(() => api.DELETE('/api/v1/schools/{school}/learners/{learner}/badge/', at(learner)));
      if (!refused) await reload();
      return refused;
    },
    makeBadges: async () => {
      const cls = Number(view.cls);
      const body = Number.isInteger(cls) && cls > 0 ? { class_id: cls } : {};
      let badges: readonly NewBadge[] = [];
      let problem: Refusal = null;
      // Some at a time, until every learner has one.
      for (let left = 1; left > 0 && !problem; ) {
        const { data, refused } = await sent(() => api.POST('/api/v1/schools/{school}/sign-in-badges/', { params: { path: { school } }, body }));
        badges = [...badges, ...(data?.badges ?? [])];
        problem = refused;
        left = data?.badges.length ? data.left : 0;
      }
      void reload();
      return { badges, problem };
    },
    invite: async ({ email, stream, message }) => {
      const { data, refused } = await sent(() => api.POST('/api/v1/schools/{school}/learner-invitations/', { params: { path: { school } }, body: { email, stream_id: stream, message } }));
      return data ?? refused ?? SEND_FAILED;
    },
    endLink: async (link, reason) => {
      const { refused } = await sent(() => api.POST('/api/v1/family/links/{id}/decline/', { params: { path: { id: link } }, body: { reason } }));
      if (!refused) await reload();
      return refused;
    },
    leave: async (learner, how) => {
      const body = { kind: how.kind, new_school: how.newSchool, last_day: how.lastDay, reason: how.reason };
      const { data, refused } = await sent(() => api.POST('/api/v1/schools/{school}/learners/{learner}/departure/', { ...at(learner), body }));
      if (!data) return refused ?? SEND_FAILED;
      void reload();
      return data;
    },
    keep: async (learner) => {
      const { refused } = await sent(() => api.DELETE('/api/v1/schools/{school}/learners/{learner}/departure/', at(learner)));
      if (!refused) await reload();
      return refused;
    },
    letter: async (learner) => {
      const { data, refused } = await sent(() => api.GET('/api/v1/schools/{school}/learners/{learner}/transfer-letter.pdf', { ...at(learner.id), parseAs: 'arrayBuffer' }));
      if (!data) return refused ?? SEND_FAILED;
      return (await saveFile(`${learner.name} transfer letter.pdf`, data as unknown as ArrayBuffer, 'application/pdf')) ?? null;
    },
  };
}

const SAMPLE_BADGE = { badge: 'ABCDEFGHJK23', pin: '4071' };

const SAMPLE_PHONE = { phone: '+256772305418', network: 'MTN' };

/** Design builds: any learner of the sample is on the Free plan, with a parent who can be asked. */
const samplePlans = (learners: readonly SchoolLearner[], plans: LearnerPlans['plans']): PlansCalls => ({
  load: async (id): Promise<LearnerPlans> => ({
    currency: 'UGX',
    closed: '',
    plans,
    learners: learners
      .filter((l) => l.id === id)
      .map((l) => ({ id, name: l.name, class: l.class, ...SAMPLE_PHONE, status: 'not_asked', reason: '', paid_until: null, plan: null, billing: null, amount: null, can_ask: true })),
  }),
  setPhone: async () => null,
  ask: async () => null,
});

/** Design builds: the same list and boxes on a copy of the sample. */
export function useSampleLearners(sample: SchoolLearners, plans: LearnerPlans['plans']): LearnersDesk {
  const [learners, setLearners] = useState<readonly SchoolLearner[]>(sample.learners);
  const [view, set] = useState<LearnersView>(ALL);
  const change = (id: number, next: Partial<SchoolLearner>) => setLearners((prev) => prev.map((l) => (l.id === id ? { ...l, ...next } : l)));
  const q = view.q.trim().toLowerCase();
  const shown = learners.filter(
    (l) => l.active === (view.status === 'active') && `${l.name} ${l.admission}`.toLowerCase().includes(q) && (view.cls === '' || String(l.class_id ?? 'none') === view.cls),
  );
  const without = shown.filter((l) => !l.badge);
  const here = learners.filter((l) => l.active);
  const counts = { learners: here.length, no_class: here.filter((l) => !l.class_id).length, no_badge: here.filter((l) => !l.badge).length };
  const badgeFor = (l: SchoolLearner): NewBadge => ({ ...SAMPLE_BADGE, learner_id: l.id, name: l.name, class: l.class });
  return {
    page: { ...sample, counts, learners: shown, count: shown.length },
    failed: false,
    retry: () => undefined,
    view,
    plans: samplePlans(learners, plans),
    setView: (v) => set((was) => ({ ...was, ...v })),
    putInClass: async (id, stream, subjects) => {
      change(id, { class_id: stream, class: sample.streams.find((s) => s.id === stream)?.name ?? '', subject_classes: [...subjects] });
      return null;
    },
    makeBadge: async (l) => {
      change(l.id, { badge: true });
      return badgeFor(l);
    },
    takeBadge: async (id) => {
      change(id, { badge: false });
      return null;
    },
    makeBadges: async () => {
      setLearners((prev) => prev.map((l) => ({ ...l, badge: true })));
      return { badges: without.map(badgeFor), problem: null };
    },
    invite: async () => ({ needs_parent: true }),
    endLink: async (link) => {
      setLearners((prev) => prev.map((l) => ({ ...l, parents: l.parents.filter((p) => p.link_id !== link) })));
      return null;
    },
    leave: async (id, how) => {
      const ended = how.lastDay <= schoolDay(new Date());
      const departure: Departure = { kind: how.kind, new_school: how.newSchool, last_day: how.lastDay, class: learners.find((l) => l.id === id)?.class ?? '', ended };
      change(id, { departure, active: !ended, ...(ended ? { class: '', class_id: null, subject_classes: [] } : {}) });
      return departure;
    },
    keep: async (id) => {
      change(id, { departure: null, active: true });
      return null;
    },
    letter: async () => null,
  };
}
