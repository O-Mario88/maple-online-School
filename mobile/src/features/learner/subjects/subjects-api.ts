/**
 * The Subject Library's reads: the learner's subjects (GET /api/v1/learner/subjects/), one subject
 * (GET /api/v1/learner/subjects/{key}/) with its items from the main library, one of its topics
 * (GET /api/v1/learner/subjects/{key}/topics/{topic}/) as the curriculum review placed things on it, one of its Activities
 * of Integration with the learner's work on it (…/activities/{activity}/, which they start, save, hand in and reflect on
 * there), one of its exercises with the learner's latest try (…/exercises/{exercise}/, which they check and
 * self-check there), and a search of their class's
 * library items (GET /api/v1/library/items/), which the server filters to what the learner may see. The past
 * papers come from the past papers page's own read (usePracticePapers) and the reading progress from the
 * library's (useContinue). Opening anything goes through openResource.
 */
import { usePracticeRecord } from '@/lib/learning/queries';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import type { LibraryItem } from '@/lib/library/library';
import { useContinue } from '@/lib/library/queries';
import { REPORT_REACHED_NOBODY } from '@/lib/squad';
import { saveRefused } from '@/lib/work/changed-elsewhere';

import { handInKey, readRevision, secondHandInKey, type ActivityAttemptInput, type ActivityDiscussion, type ActivityFollowUp, type LearnerActivity, type SecondPartInput } from './activity';
import type { ExerciseAnswer, ExercisePractice, SelfCheck } from './exercise';
import { type ResourceTarget, resourceHref, type SubjectLibrary, type SubjectPage } from './subject-library';
import type { TopicPage } from './topic-workspace';

const STALE_MS = 60_000;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

/** Opens a resource in its viewer: the one way every Subject Library card opens something. */
export function openResource(target: ResourceTarget): void {
  router.push(resourceHref(target));
}

export function useSubjectLibrary() {
  return useQuery({
    queryKey: ['learner', 'subjects'],
    queryFn: async (): Promise<SubjectLibrary> => {
      const { data, error } = await api.GET('/api/v1/learner/subjects/');
      if (error || !data) throw new Error(problem(error, 'Could not load your subjects.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

export function useSubjectPage(key: string, enabled = true) {
  return useQuery({
    queryKey: ['learner', 'subjects', key],
    enabled: enabled && Boolean(key),
    queryFn: async (): Promise<SubjectPage> => {
      const { data, error } = await api.GET('/api/v1/learner/subjects/{key}/', { params: { path: { key } } });
      if (error || !data) throw new Error(problem(error, 'Could not load this subject.'));
      return data;
    },
    staleTime: STALE_MS,
    retry: (count, error) => count < 2 && !/isn't one of yours/.test(error.message),
  });
}

export function useSubjectTopic(key: string, topic: number) {
  return useQuery({
    queryKey: ['learner', 'subjects', key, 'topics', topic],
    queryFn: async (): Promise<TopicPage> => {
      const { data, error } = await api.GET('/api/v1/learner/subjects/{key}/topics/{topic}/', { params: { path: { key, topic } } });
      if (error || !data) throw new Error(problem(error, 'Could not load this topic.'));
      return data;
    },
    // A workspace with no topic open asks for none (no topic is 0).
    enabled: topic > 0,
    staleTime: STALE_MS,
  });
}

export function useLearnerActivity(key: string, activity: number) {
  return useQuery({
    queryKey: ['learner', 'subjects', key, 'activities', activity],
    queryFn: async (): Promise<LearnerActivity> => {
      const { data, error } = await api.GET('/api/v1/learner/subjects/{key}/activities/{activity}/', { params: { path: { key, activity } } });
      if (error || !data) throw new Error(problem(error, 'Could not load this activity.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

/**
 * The learner's work on an activity: start, save, hand in and reflect. Each answers with the activity and the work
 * as they now stand, which replace the cached read; the subject's list is refetched for its status badges.
 */
/**
 * The follow-ups a teacher scheduled for the learner in the subject that have opened: the task to do, the activity
 * whose work it follows, its window and how it went.
 */
export function useActivityFollowUps(key: string, enabled = true) {
  return useQuery({
    queryKey: ['learner', 'subjects', key, 'follow-ups'],
    enabled: enabled && key !== '',
    queryFn: async (): Promise<ActivityFollowUp[]> => {
      const { data, error } = await api.GET('/api/v1/learner/subjects/{key}/follow-ups/', { params: { path: { key } } });
      if (error || !data) throw new Error(problem(error, 'Could not load your follow-ups.'));
      return data.results;
    },
  });
}

/** How often an open discussion is read again, so a learner sees what their squad and teacher wrote. */
const DISCUSSION_REFRESH_MS = 20_000;

const discussionKey = (key: string, activity: number) => ['learner', 'subjects', key, 'activities', activity, 'discussion'];

/**
 * The learner's study squad's discussion of an activity. It is asked for only while the activity's own read says
 * the discussion is open to the learner: the server decides that on every request, and sends nothing of a closed one.
 */
export function useActivityDiscussion(key: string, activity: number, enabled: boolean) {
  return useQuery({
    queryKey: discussionKey(key, activity),
    enabled: enabled && key !== '',
    queryFn: async (): Promise<ActivityDiscussion> => {
      const { data, error } = await api.GET('/api/v1/learner/subjects/{key}/activities/{activity}/discussion/', { params: { path: { key, activity } } });
      if (error || !data) throw new Error(problem(error, 'Could not load the discussion.'));
      return data;
    },
    // Read afresh whenever it opens again (after a hand-in there is more to read), then on the interval.
    staleTime: 0,
    refetchInterval: DISCUSSION_REFRESH_MS,
  });
}

/**
 * Writing in the discussion and reporting a problem in it. A message is shown only as the server stored it: the
 * discussion is read again once it is taken. A report goes to the squad's reports, which the class's teacher and
 * the school's leaders read; it rejects with what to do next when the squad has nobody who was told.
 */
export function useActivityDiscussionActions(key: string, activity: number) {
  const client = useQueryClient();
  const say = useMutation({
    mutationFn: async (body: { text: string; reply_to: number | null }): Promise<void> => {
      const { data, error } = await api.POST('/api/v1/learner/subjects/{key}/activities/{activity}/discussion/messages/', { params: { path: { key, activity } }, body });
      if (error || !data) throw new Error(problem(error, 'Not sent. Check your connection and try again.'));
    },
    onSuccess: () => client.invalidateQueries({ queryKey: discussionKey(key, activity) }),
  });
  const report = useMutation({
    mutationFn: async (told: { slug: string; reason: string }): Promise<void> => {
      const { data, error } = await api.POST('/api/v1/learner/squads/{slug}/reports/', { params: { path: { slug: told.slug } }, body: { reason: told.reason } });
      if (error || !data) throw new Error(problem(error, 'Not sent. Check your connection and try again.'));
      if (!data.notified) throw new Error(REPORT_REACHED_NOBODY);
    },
  });
  return { say, report };
}

export function useActivityWork(key: string, activity: number) {
  const client = useQueryClient();
  const path = { key, activity };
  const read = ['learner', 'subjects', key, 'activities', activity];
  const settle = (view: LearnerActivity) => {
    client.setQueryData(read, view);
    // The Assignments list and the home say where this work stands.
    return Promise.all([client.invalidateQueries({ queryKey: ['learner', 'subjects', key], exact: true }), client.invalidateQueries({ queryKey: ['learner', 'work'] })]);
  };
  const start = useMutation({
    mutationFn: async (): Promise<LearnerActivity> => {
      const { data, error } = await api.POST('/api/v1/learner/subjects/{key}/activities/{activity}/attempt/', { params: { path } });
      if (error || !data) throw new Error(problem(error, 'Could not start the activity.'));
      return data;
    },
    onSuccess: settle,
  });
  const save = useMutation({
    mutationFn: async (body: ActivityAttemptInput): Promise<LearnerActivity> => {
      const header = readRevision(client.getQueryData<LearnerActivity>(read));
      const { data, error } = await api.PUT('/api/v1/learner/subjects/{key}/activities/{activity}/attempt/', { params: { path, header }, body });
      if (error || !data) throw saveRefused(error, 'Could not save your work.');
      return data;
    },
    onSuccess: settle,
  });
  const submit = useMutation({
    mutationFn: async (): Promise<LearnerActivity> => {
      const handIn = handInKey(client.getQueryData<LearnerActivity>(read));
      const header = handIn ? { 'Idempotency-Key': handIn } : {};
      const { data, error } = await api.POST('/api/v1/learner/subjects/{key}/activities/{activity}/attempt/submit/', { params: { path, header } });
      if (error || !data) throw new Error(problem(error, 'Could not hand in your work.'));
      return data;
    },
    onSuccess: settle,
    // A hand-in whose answer was lost may have landed: read the work again, so the page shows what Maple holds.
    onError: () => client.invalidateQueries({ queryKey: read }),
  });
  const reflect = useMutation({
    mutationFn: async (reflection: string): Promise<LearnerActivity> => {
      const { data, error } = await api.PUT('/api/v1/learner/subjects/{key}/activities/{activity}/attempt/reflection/', { params: { path }, body: { reflection } });
      if (error || !data) throw new Error(problem(error, 'Could not save your reflection.'));
      return data;
    },
    onSuccess: settle,
  });
  const saveSecond = useMutation({
    mutationFn: async (body: SecondPartInput): Promise<LearnerActivity> => {
      const header = readRevision(client.getQueryData<LearnerActivity>(read));
      const { data, error } = await api.PUT('/api/v1/learner/subjects/{key}/activities/{activity}/attempt/second-part/', { params: { path, header }, body });
      if (error || !data) throw saveRefused(error, 'Could not save your answer to the second part.');
      return data;
    },
    onSuccess: settle,
  });
  const submitSecond = useMutation({
    mutationFn: async (): Promise<LearnerActivity> => {
      const handIn = secondHandInKey(client.getQueryData<LearnerActivity>(read));
      const header = handIn ? { 'Idempotency-Key': handIn } : {};
      const { data, error } = await api.POST('/api/v1/learner/subjects/{key}/activities/{activity}/attempt/second-part/submit/', { params: { path, header } });
      if (error || !data) throw new Error(problem(error, 'Could not hand in the second part.'));
      return data;
    },
    onSuccess: settle,
    // As for the first part: a hand-in whose answer was lost may have landed, so read the work again.
    onError: () => client.invalidateQueries({ queryKey: read }),
  });
  const readAgain = () => client.invalidateQueries({ queryKey: read });
  return { start, save, submit, reflect, saveSecond, submitSecond, readAgain };
}

export function useLearnerExercise(key: string, exercise: number) {
  return useQuery({
    queryKey: ['learner', 'subjects', key, 'exercises', exercise],
    queryFn: async (): Promise<ExercisePractice> => {
      const { data, error } = await api.GET('/api/v1/learner/subjects/{key}/exercises/{exercise}/', { params: { path: { key, exercise } } });
      if (error || !data) throw new Error(problem(error, 'Could not load this exercise.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

/**
 * Checking an exercise, self-checking its written answers and thinking again about one question. Each answers with the exercise and the latest try,
 * which replace the cached read; the subject and its topics are refetched for their best scores.
 */
export function useExerciseTries(key: string, exercise: number) {
  const client = useQueryClient();
  const path = { key, exercise };
  const settle = (view: ExercisePractice) => {
    client.setQueryData(['learner', 'subjects', key, 'exercises', exercise], view);
    return Promise.all([
      client.invalidateQueries({ queryKey: ['learner', 'subjects', key], exact: true }),
      client.invalidateQueries({ queryKey: ['learner', 'subjects', key, 'topics'] }),
    ]);
  };
  const check = useMutation({
    mutationFn: async (answers: Record<string, ExerciseAnswer>): Promise<ExercisePractice> => {
      const { data, error } = await api.POST('/api/v1/learner/subjects/{key}/exercises/{exercise}/attempts/', { params: { path }, body: { answers } });
      if (error || !data) throw new Error(problem(error, 'Could not check your work.'));
      return data;
    },
    onSuccess: settle,
  });
  const selfCheck = useMutation({
    mutationFn: async (checks: Record<string, SelfCheck>): Promise<ExercisePractice> => {
      const { data, error } = await api.PUT('/api/v1/learner/subjects/{key}/exercises/{exercise}/attempts/latest/self-check/', { params: { path }, body: { checks } });
      if (error || !data) throw new Error(problem(error, 'Could not save how close you came.'));
      return data;
    },
    onSuccess: settle,
  });
  const think = useMutation({
    mutationFn: async (thought: string): Promise<ExercisePractice> => {
      const { data, error } = await api.PUT('/api/v1/learner/subjects/{key}/exercises/{exercise}/attempts/latest/thought/', { params: { path }, body: { thought } });
      if (error || !data) throw new Error(problem(error, 'Could not save what you wrote.'));
      return data;
    },
    onSuccess: settle,
  });
  return { check, selfCheck, think };
}

export interface ClassResources {
  items: LibraryItem[];
  count: number;
}

/** A page of the main library's items for a class level that match a search, featured first and then newest. */
export function useClassResources(level: number | null, search: string, page: number) {
  const q = search.trim();
  return useQuery({
    queryKey: ['library', 'class', level, q, page],
    enabled: level !== null && q !== '',
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ClassResources> => {
      const query = { class_level: level ?? undefined, page, q };
      const { data, error } = await api.GET('/api/v1/library/items/', { params: { query } });
      if (error || !data) throw new Error(problem(error, 'Could not load your class resources.'));
      return { items: data.results, count: data.count };
    },
    staleTime: STALE_MS,
  });
}

/** How far the learner is in each library item, 0 to 100, from their saved progress. */
export function useProgress(): ReadonlyMap<string, number> {
  const unfinished = useContinue(true);
  return useMemo(() => new Map((unfinished.data ?? []).map((c) => [c.item, Number(c.completion_percentage)])), [unfinished.data]);
}

/** The papers the learner has finished, by id, from their own record. */
export function useSatPapers(): ReadonlySet<number> {
  const record = usePracticeRecord();
  return new Set((record.data?.attempts ?? []).filter((a) => a.completed).map((a) => a.paper_id));
}
