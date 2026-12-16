/**
 * The learner's course (GET /api/v1/learner/course/): one of their classes, with its curriculum topics,
 * lessons and the learner's progress. Without a class, the one they studied last.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

const STALE_MS = 60_000;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useLearnerCourse(classId: number | null) {
  return useQuery({
    queryKey: ['learner', 'course', classId],
    queryFn: async () => {
      const query = classId === null ? {} : { class: classId };
      const { data, error } = await api.GET('/api/v1/learner/course/', { params: { query } });
      if (error || !data) throw new Error(problem(error, 'Could not load your course.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

/** Joins the study squad of the learner's class (POST /api/v1/learner/course/squad/), then reloads the course. */
export function useJoinCourseSquad() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (classId: number) => {
      const { error } = await api.POST('/api/v1/learner/course/squad/', { params: { query: { class: classId } } });
      if (error) throw new Error(problem(error, 'Could not join the study squad.'));
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['learner', 'course'] }),
  });
}
