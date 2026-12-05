/**
 * The Subject Library's reads: the learner's subjects (GET /api/v1/learner/subjects/), one subject
 * (GET /api/v1/learner/subjects/{key}/) with its items from the main library, one of its topics
 * (GET /api/v1/learner/subjects/{key}/topics/{topic}/) as the curriculum review placed things on it, and a search of their class's
 * library items (GET /api/v1/library/items/), which the server filters to what the learner may see. The past
 * papers come from the past papers page's own read (usePracticePapers) and the reading progress from the
 * library's (useContinue). Opening anything goes through openResource.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import type { LibraryItem } from '@/lib/library/library';
import { useContinue } from '@/lib/library/queries';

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

export function useSubjectPage(key: string) {
  return useQuery({
    queryKey: ['learner', 'subjects', key],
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
    staleTime: STALE_MS,
  });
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
