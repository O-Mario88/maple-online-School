/** The results tabs' reads and writes: GET teacher/results/, GET teacher/outcomes/, GET teacher/support/, GET teacher/what-helps/, GET teacher/study-options/, POST teacher/study-recommendations/. */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { useFreshInFront } from '@/lib/api/fresh-in-front';
import { newIdempotencyKey } from '@/lib/api/use-submit';

import type { Help } from './helps-data';
import type { Topic, TopicDetail } from './outcomes-data';
import type { Support } from './support-data';
import type { Results, StudyOption, StudyOptions, Target, Purpose, WorkResult } from './results-data';

const KEY = ['teacher', 'results'] as const;
const NOT_LOADED = 'Could not load your classes’ results.';
const NOT_SAVED = 'Not saved. Try again.';

const wordsOf = (error: unknown, fallback: string): string => (error as { detail?: string } | undefined)?.detail ?? fallback;

function take<T>({ data, error }: { data?: T; error?: unknown }, fallback: string): T {
  if (error || data === undefined) throw new Error(wordsOf(error, fallback));
  return data;
}

const among = (classes: readonly number[]) => (classes.length ? { classes: classes.join(',') } : {});

/** The work the classes handed in, and the terms to choose from. No classes named is every one of the teacher's here. */
export function useClassResults(classes: readonly number[], term: string) {
  return useFreshInFront(
    useQuery({
      queryKey: [...KEY, 'list', classes.join(','), term],
      queryFn: async (): Promise<Results> => take(await api.GET('/api/v1/teacher/results/', { params: { query: { ...among(classes), ...(term ? { term: Number(term) } : {}) } } }), NOT_LOADED),
      placeholderData: keepPreviousData,
    }),
  );
}

export function useClassResult(key: string, classes: readonly number[]) {
  return useFreshInFront(
    useQuery({
      queryKey: [...KEY, 'one', key, classes.join(',')],
      queryFn: async (): Promise<WorkResult> => take(await api.GET('/api/v1/teacher/results/{key}/', { params: { path: { key }, query: among(classes) } }), NOT_LOADED),
      enabled: key !== '',
    }),
  );
}

/** How the classes stand on each topic; a term keeps the topics its work was on. */
export function useTopics(classes: readonly number[], term: string, asked: boolean) {
  return useFreshInFront(
    useQuery({
      queryKey: [...KEY, 'topics', classes.join(','), term],
      queryFn: async (): Promise<readonly Topic[]> => take(await api.GET('/api/v1/teacher/outcomes/', { params: { query: { ...among(classes), ...(term ? { term: Number(term) } : {}) } } }), 'Could not load your classes’ topics.').topics,
      enabled: asked,
      placeholderData: keepPreviousData,
    }),
  );
}

export function useTopic(topic: number, classes: readonly number[], asked: boolean) {
  return useFreshInFront(
    useQuery({
      queryKey: [...KEY, 'topic', topic, classes.join(',')],
      queryFn: async (): Promise<TopicDetail> => take(await api.GET('/api/v1/teacher/outcomes/{topic}/', { params: { path: { topic }, query: among(classes) } }), 'Could not load the topic.'),
      enabled: asked && topic > 0,
    }),
  );
}

/** What the teacher set for learners of the classes, and where it stands. */
export function useSupport(classes: readonly number[], term: string, asked: boolean) {
  return useFreshInFront(
    useQuery({
      queryKey: [...KEY, 'support', classes.join(','), term],
      queryFn: async (): Promise<readonly Support[]> => take(await api.GET('/api/v1/teacher/support/', { params: { query: { ...among(classes), ...(term ? { term: Number(term) } : {}) } } }), 'Could not load what you have set.').support,
      enabled: asked,
      placeholderData: keepPreviousData,
    }),
  );
}

/** How marks stood before and after each kind of study. Topic 0 is every one. */
export function useHelps(classes: readonly number[], term: string, topic: number, asked: boolean) {
  return useFreshInFront(
    useQuery({
      queryKey: [...KEY, 'helps', classes.join(','), term, topic],
      queryFn: async (): Promise<readonly Help[]> =>
        take(await api.GET('/api/v1/teacher/what-helps/', { params: { query: { ...among(classes), ...(term ? { term: Number(term) } : {}), ...(topic ? { topic } : {}) } } }), 'Could not load the marks before and after study.').kinds,
      enabled: asked,
      placeholderData: keepPreviousData,
    }),
  );
}

/** Says a question is fine, or takes that back. Rejects with the server's words. */
export function useCheckQuestion(key: string, classes: readonly number[]) {
  const client = useQueryClient();
  return async (part: string, fine: boolean): Promise<void> => {
    const next = take(await api.PUT('/api/v1/teacher/results/{key}/questions/{part}/check/', { params: { path: { key, part }, query: among(classes) }, body: { fine } }), NOT_SAVED);
    client.setQueryData([...KEY, 'one', key, classes.join(',')], next);
    await client.invalidateQueries({ queryKey: [...KEY, 'list'] });
  };
}

export function useStudyOptions(classes: readonly number[], target: Pick<Target, 'topic' | 'outcome'> | null, purpose: Purpose, asked: boolean) {
  return useQuery({
    queryKey: [...KEY, 'study', classes.join(','), target?.topic ?? 0, target?.outcome ?? 0, purpose],
    queryFn: async (): Promise<StudyOptions> =>
      take(await api.GET('/api/v1/teacher/study-options/', { params: { query: { ...among(classes), purpose, ...(target ? { topic: target.topic } : {}), ...(target?.outcome ? { outcome: target.outcome } : {}) } } }), 'Could not load what there is to study.'),
    enabled: asked,
    placeholderData: keepPreviousData,
  });
}

/** Who it is for: learners by number, everyone in a class, or a squad. */
export type Audience = { readonly learners: number[] } | { readonly class_id: number } | { readonly squad_id: number };

export interface Setting {
  readonly audience: Audience;
  readonly purpose: Purpose;
  readonly subject: string;
  readonly target: Target;
  readonly study: readonly StudyOption[];
  readonly finish: string;
  readonly check: string;
  readonly tellParents: boolean;
}

/** A learner who was not given something, why, and what: '' where it was everything chosen. */
export interface LeftOut {
  readonly name: string;
  readonly reason: string;
  readonly what: string;
}

export interface SetOutcome {
  readonly learners: number;
  readonly leftOut: readonly LeftOut[];
}

const NOBODY = 'no_learners';

type Refused = components['schemas']['StudyRecipient'];

/** One line for each learner and reason, naming what it was where some of what was chosen did reach them. */
function leftOutOf(each: readonly { title: string; refused: readonly Refused[] }[]): LeftOut[] {
  const rows = new Map<string, { name: string; reason: string; titles: string[] }>();
  for (const { title, refused } of each) {
    for (const r of refused) {
      const reason = r.reason ?? '';
      const key = `${r.learner}:${reason}`;
      const row = rows.get(key) ?? { name: r.name || 'A learner you don’t teach', reason, titles: [] };
      rows.set(key, { ...row, titles: [...row.titles, title] });
    }
  }
  return [...rows.values()].map(({ name, reason, titles }) => ({ name, reason, what: titles.length === each.length ? '' : titles.join(', ') }));
}

const CRITERION = 'Your next marked work on this shows it.';

/** Sets each thing chosen for the learners, each a record of its own. A retry after a failure sets nothing twice. */
export function useSetStudy() {
  const client = useQueryClient();
  // One key for each thing set, kept until all of them are: several are sent, and any may fail.
  const keys = useRef(new Map<string, string>());
  return async (s: Setting): Promise<SetOutcome> => {
    let learners = 0;
    const each: { title: string; refused: readonly Refused[] }[] = [];
    for (const o of s.study) {
      const body = {
        ...s.audience,
        subject: s.subject,
        skill: s.target.name,
        goal: s.purpose === 'support' ? `Show you can do this: ${s.target.label}` : `Go further with ${s.target.label}`,
        criterion: CRITERION,
        purpose: s.purpose,
        required: s.purpose === 'support',
        ...(s.target.outcome ? { competency_id: s.target.outcome } : {}),
        resource: o.content_item ? { kind: o.kind, content_item: o.content_item } : { kind: o.kind, ref: o.ref },
        effort_minutes: o.minutes,
        due_on: s.finish,
        review_on: s.check,
        tell_parents: s.tellParents,
      };
      const intent = JSON.stringify(body);
      const key = keys.current.get(intent) ?? newIdempotencyKey();
      keys.current.set(intent, key);
      const answer = await api.POST('/api/v1/teacher/study-recommendations/', { params: { header: { 'Idempotency-Key': key } }, body });
      // Nobody can have this one: the others may still reach them.
      const refusal = answer.error as { code?: string; excluded?: Refused[] } | undefined;
      if (refusal?.code === NOBODY) {
        each.push({ title: o.title, refused: refusal.excluded ?? [] });
        continue;
      }
      const done = take(answer, NOT_SAVED);
      learners = Math.max(learners, done.recipients);
      each.push({ title: o.title, refused: done.excluded });
    }
    keys.current = new Map();
    await Promise.all(['study', 'support'].map((part) => client.invalidateQueries({ queryKey: [...KEY, part] })));
    return { learners, leftOut: leftOutOf(each) };
  };
}
