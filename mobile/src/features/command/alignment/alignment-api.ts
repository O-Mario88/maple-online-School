/**
 * The curriculum review's data (/api/v1/curriculum/alignment/…, platform admins). Every change returns the
 * review as it now stands; the level's list and counts are refetched after it.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import {
  checkedLevelPage,
  type AlignmentLevelPage,
  type AlignmentMappingInput,
  type AlignmentReview,
  type AlignmentStatus,
  type PaperLabel,
  type ResourceKind,
} from '@/lib/curriculum/alignment';

type ApiError = components['schemas']['Error'] | undefined;
type Topic = components['schemas']['CurriculumTopic'];
type Competency = components['schemas']['Competency'];

const STALE_MS = 5 * 60 * 1000;
const KEY = ['curriculum', 'alignment'] as const;

function fail(error: ApiError, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** A level's resources, filtered by status (null for all), a page at a time. */
export function useAlignmentLevel(level: number | null, status: AlignmentStatus | null, page: number) {
  return useQuery({
    queryKey: [...KEY, 'level', level, status, page],
    enabled: level !== null,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<AlignmentLevelPage> => {
      const { data, error } = await api.GET('/api/v1/curriculum/alignment/levels/{level}/', {
        params: { path: { level: level ?? 0 }, query: { page, ...(status ? { status } : {}) } },
      });
      if (error || !data) fail(error, 'Could not load the review.');
      return checkedLevelPage(data);
    },
  });
}

export interface ResourceRef {
  kind: ResourceKind;
  id: string;
}

export function useAlignmentReview(ref: ResourceRef | null) {
  return useQuery({
    queryKey: [...KEY, 'review', ref?.kind, ref?.id],
    enabled: ref !== null,
    queryFn: async (): Promise<AlignmentReview> => {
      const { data, error } = await api.GET('/api/v1/curriculum/alignment/{kind}/{ref}/', {
        params: { path: { kind: ref?.kind ?? 'items', ref: ref?.id ?? '' } },
      });
      if (error || !data) fail(error, 'Could not load this resource’s review.');
      return data;
    },
  });
}

export interface ReviewChange {
  status: AlignmentStatus;
  note: string;
  paper_label?: PaperLabel;
}

/** Saving a status, adding a mapping and removing one, for one resource. */
export function useAlignmentChanges(ref: ResourceRef) {
  const client = useQueryClient();
  const path = { kind: ref.kind, ref: ref.id };
  const settle = (review?: AlignmentReview) => {
    if (review) client.setQueryData([...KEY, 'review', ref.kind, ref.id], review);
    // A review changes what counts towards the coverage matrix (7a).
    void client.invalidateQueries({ queryKey: ['curriculum', 'coverage'] });
    return client.invalidateQueries({ queryKey: [...KEY, 'level'] });
  };
  const save = useMutation({
    mutationFn: async (body: ReviewChange): Promise<AlignmentReview> => {
      const { data, error } = await api.PUT('/api/v1/curriculum/alignment/{kind}/{ref}/', { params: { path }, body });
      if (error || !data) fail(error, 'Could not save the review.');
      return data;
    },
    onSuccess: settle,
  });
  const add = useMutation({
    mutationFn: async (body: AlignmentMappingInput): Promise<AlignmentReview> => {
      const { data, error } = await api.POST('/api/v1/curriculum/alignment/{kind}/{ref}/mappings/', { params: { path }, body });
      if (error || !data) fail(error, 'Could not add the mapping.');
      return data;
    },
    onSuccess: settle,
  });
  const remove = useMutation({
    mutationFn: async (mapping: number): Promise<void> => {
      const { error, response } = await api.DELETE('/api/v1/curriculum/alignment/{kind}/{ref}/mappings/{mapping}/', {
        params: { path: { ...path, mapping } },
      });
      if (error || !response.ok) fail(error, 'Could not remove the mapping.');
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: [...KEY, 'review', ref.kind, ref.id] });
      return settle();
    },
  });
  return { save, add, remove };
}

/** A class's topics in one subject. */
export function useTopics(classId: number | null, subjectId: number | null) {
  return useQuery({
    queryKey: ['curriculum', 'topics', classId, subjectId],
    enabled: classId !== null && subjectId !== null,
    staleTime: STALE_MS,
    queryFn: async (): Promise<Topic[]> => {
      const { data, error } = await api.GET('/api/v1/curriculum/topics/', {
        params: { query: { class_level: classId ?? 0, subject: subjectId ?? 0 } },
      });
      if (error || !data) fail(error, 'Could not load the topics.');
      return data.results;
    },
  });
}

/** A topic's outcomes. */
export function useOutcomes(topicId: number | null) {
  return useQuery({
    queryKey: ['curriculum', 'competencies', topicId],
    enabled: topicId !== null,
    staleTime: STALE_MS,
    queryFn: async (): Promise<Competency[]> => {
      const { data, error } = await api.GET('/api/v1/curriculum/topic-competencies/', { params: { query: { topic: topicId ?? 0 } } });
      if (error || !data) fail(error, 'Could not load the topic’s outcomes.');
      return data.results;
    },
  });
}
