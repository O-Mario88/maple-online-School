/**
 * The dashboards' data from Maple's operational layer and the learner's study suggestions:
 * - risk (/api/v1/ops/risk/): teachers see their classes, leaders their school, parents their own children;
 * - suggestions (/api/v1/ops/recommendations/): each person's own, to accept or dismiss;
 * - study next (/api/v1/library/study-next/): a learner's own study material, with no marks or risk.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type RiskSnapshot = components['schemas']['RiskSnapshot'];
export type Suggestion = components['schemas']['Recommendation'];
export type StudyTopic = { topic: string; subject: string; items: { id: string; title: string; type: string }[] };

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Learners at `tier` or worse that the person may see, worst first. */
export function useRisk(tier: 'low' | 'watch' | 'high' | 'critical' = 'watch', enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['ops', 'risk', tier],
    queryFn: async (): Promise<RiskSnapshot[]> => {
      const { data, error } = await api.GET('/api/v1/ops/risk/', { params: { query: { tier } } });
      if (error || !data) fail(error, 'Could not load learners who need support.');
      return data.results;
    },
    staleTime: 60_000,
  });
}

/** The person's own pending suggestions. */
export function useSuggestions(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['ops', 'suggestions'],
    queryFn: async (): Promise<Suggestion[]> => {
      const { data, error } = await api.GET('/api/v1/ops/recommendations/', { params: { query: { status: 'pending' } } });
      if (error || !data) fail(error, 'Could not load suggestions.');
      return data.results;
    },
    staleTime: 60_000,
  });
}

/** Accept or dismiss one of the person's suggestions. */
export function useDecideSuggestion() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: number; action: 'accept' | 'dismiss' }): Promise<void> => {
      const path = action === 'accept' ? '/api/v1/ops/recommendations/{id}/accept/' : '/api/v1/ops/recommendations/{id}/dismiss/';
      const { error } = await api.POST(path, { params: { path: { id } } });
      if (error) fail(error, 'Could not save that. Please try again.');
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['ops', 'suggestions'] }),
  });
}

/** A learner's own study suggestions. */
export function useStudyNext(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['library', 'study-next'],
    queryFn: async (): Promise<StudyTopic[]> => {
      const { data, error } = await api.GET('/api/v1/library/study-next/');
      if (error || !data) fail(error, 'Could not load study suggestions.');
      return data.results;
    },
    staleTime: 60_000,
  });
}
