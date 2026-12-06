/** Schemes of work and lesson plans from the API (/api/v1/curriculum/schemes/, /lesson-plans/), phase 6d. */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';

import type { LessonPlan, LessonPlanInput, Scheme, SchemeReviewDecision, SchemesPage, SchemeWeekInput } from './schemes';

const LIST = ['curriculum', 'schemes'] as const;
const schemeKey = (id: number) => ['curriculum', 'scheme', id] as const;
const planKey = (id: number) => ['curriculum', 'lesson-plan', id] as const;

const detailOf = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

/** The person's schemes and, where they approve, the school's; asked only of a school's teachers and leaders. */
export function useSchemes(enabled: boolean) {
  return useQuery({
    queryKey: LIST,
    enabled,
    queryFn: async (): Promise<SchemesPage> => {
      const { data, error } = await api.GET('/api/v1/curriculum/schemes/');
      if (error || !data) throw new Error(detailOf(error, 'Could not load the schemes of work.'));
      return data;
    },
  });
}

export function useScheme(id: number | null) {
  return useQuery({
    queryKey: schemeKey(id ?? 0),
    enabled: id != null,
    queryFn: async (): Promise<Scheme> => {
      const { data, error } = await api.GET('/api/v1/curriculum/schemes/{id}/', { params: { path: { id: id ?? 0 } } });
      if (error || !data) throw new Error(detailOf(error, 'Could not open the scheme of work.'));
      return data;
    },
  });
}

/** Keeps the scheme the server returns and refreshes the list's counts and statuses. */
function useSchemeSaved() {
  const client = useQueryClient();
  return (scheme: Scheme) => {
    client.setQueryData(schemeKey(scheme.id), scheme);
    return client.invalidateQueries({ queryKey: LIST });
  };
}

export function useCreateScheme() {
  const saved = useSchemeSaved();
  return useSubmit(
    async (body: { term_id: number; class_level_id: number; subject_id: number; from_curriculum: boolean }): Promise<Scheme> => {
      const { data, error } = await api.POST('/api/v1/curriculum/schemes/', { body });
      if (error || !data) throw new Error(detailOf(error, 'Could not start the scheme. Please try again.'));
      return data;
    },
    saved,
  );
}

export function useSaveWeeks(id: number) {
  const saved = useSchemeSaved();
  return useSubmit(
    async (weeks: SchemeWeekInput[]): Promise<Scheme> => {
      const { data, error } = await api.PUT('/api/v1/curriculum/schemes/{id}/', { params: { path: { id } }, body: { weeks } });
      if (error || !data) throw new Error(detailOf(error, 'Could not save the weeks. Please try again.'));
      return data;
    },
    saved,
  );
}

export function useSubmitScheme(id: number) {
  const saved = useSchemeSaved();
  return useSubmit(
    async (_: void): Promise<Scheme> => {
      const { data, error } = await api.POST('/api/v1/curriculum/schemes/{id}/submit/', { params: { path: { id } } });
      if (error || !data) throw new Error(detailOf(error, 'Could not submit the scheme. Please try again.'));
      return data;
    },
    saved,
  );
}

export function useReviewScheme(id: number) {
  const saved = useSchemeSaved();
  return useSubmit(
    async (body: { decision: SchemeReviewDecision; note: string }): Promise<Scheme> => {
      const { data, error } = await api.POST('/api/v1/curriculum/schemes/{id}/review/', { params: { path: { id } }, body });
      if (error || !data) throw new Error(detailOf(error, 'Could not save your review. Please try again.'));
      return data;
    },
    saved,
  );
}

export function useDeleteScheme(id: number) {
  const client = useQueryClient();
  return useSubmit(
    async (_: void): Promise<number> => {
      const { error, response } = await api.DELETE('/api/v1/curriculum/schemes/{id}/', { params: { path: { id } } });
      if (error || !response.ok) throw new Error(detailOf(error, 'Could not delete the scheme. Please try again.'));
      return id;
    },
    () => {
      client.removeQueries({ queryKey: schemeKey(id) });
      return client.invalidateQueries({ queryKey: LIST });
    },
  );
}

/** Refreshes the scheme a plan belongs to, so its week lists the plan, and the list's lesson counts. */
function usePlanSaved() {
  const client = useQueryClient();
  return (plan: LessonPlan) => {
    client.setQueryData(planKey(plan.id), plan);
    return Promise.all([client.invalidateQueries({ queryKey: schemeKey(plan.scheme_id) }), client.invalidateQueries({ queryKey: LIST })]);
  };
}

export function usePlanLesson(scheme: number) {
  const saved = usePlanSaved();
  return useSubmit(
    async (entry: number): Promise<LessonPlan> => {
      const { data, error } = await api.POST('/api/v1/curriculum/schemes/{id}/entries/{entry}/lessons/', { params: { path: { id: scheme, entry } } });
      if (error || !data) throw new Error(detailOf(error, 'Could not plan the lesson. Please try again.'));
      return data;
    },
    saved,
  );
}

export function useLessonPlan(id: number | null) {
  return useQuery({
    queryKey: planKey(id ?? 0),
    enabled: id != null,
    queryFn: async (): Promise<LessonPlan> => {
      const { data, error } = await api.GET('/api/v1/curriculum/lesson-plans/{id}/', { params: { path: { id: id ?? 0 } } });
      if (error || !data) throw new Error(detailOf(error, 'Could not open the lesson plan.'));
      return data;
    },
  });
}

export function useSaveLessonPlan(id: number) {
  const saved = usePlanSaved();
  return useSubmit(
    async (body: LessonPlanInput): Promise<LessonPlan> => {
      const { data, error } = await api.PUT('/api/v1/curriculum/lesson-plans/{id}/', { params: { path: { id } }, body });
      if (error || !data) throw new Error(detailOf(error, 'Could not save the lesson plan. Please try again.'));
      return data;
    },
    saved,
  );
}

export function useDeleteLessonPlan(id: number, scheme: number) {
  const client = useQueryClient();
  return useSubmit(
    async (_: void): Promise<number> => {
      const { error, response } = await api.DELETE('/api/v1/curriculum/lesson-plans/{id}/', { params: { path: { id } } });
      if (error || !response.ok) throw new Error(detailOf(error, 'Could not delete the lesson plan. Please try again.'));
      return id;
    },
    () => {
      client.removeQueries({ queryKey: planKey(id) });
      return Promise.all([client.invalidateQueries({ queryKey: schemeKey(scheme) }), client.invalidateQueries({ queryKey: LIST })]);
    },
  );
}
