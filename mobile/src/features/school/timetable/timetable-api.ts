/**
 * School admin › Timetable's calls to the Go API: the class's week (with the school day, what is left to schedule, the
 * double bookings, rooms, subjects, teachers and their photos), the teachers free to cover a lesson, and the page's
 * actions (add, change, copy and remove a lesson, schedule what is left, resolve a double booking, assign a cover, set
 * the school day). Each answers in the API's own words and reloads the week when it went through.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

type Lesson = components['schemas']['SchoolTimetableLesson'];
type Period = components['schemas']['SchoolTimetablePeriod'];
type Cover = components['schemas']['SchoolTimetableCover'];

export const SEND_FAILED = 'That didn’t go through. Please try again.';
const key = (school: number) => ['school', school, 'timetable'] as const;
const detailOf = (error: unknown): string => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export interface Answer<T> {
  data?: T;
  error?: string;
}

export interface WeekQuery {
  term?: number;
  class?: number;
  week?: string;
}

export interface LessonChange {
  subject?: number;
  label?: string;
  teacher?: number;
  room?: number;
  day?: number;
  start?: string;
  end?: string;
}

export interface TimetableActions {
  add: (lesson: LessonChange & { class: number; term?: number }) => Promise<Answer<Lesson>>;
  edit: (id: number, change: LessonChange) => Promise<Answer<Lesson>>;
  remove: (id: number) => Promise<Answer<unknown>>;
  duplicate: (id: number) => Promise<Answer<Lesson>>;
  schedule: (what: { class: number; term?: number; subject?: number; label?: string }) => Promise<Answer<Lesson>>;
  autoSchedule: (what: { class: number; term?: number }) => Promise<Answer<{ placed: number; left: number }>>;
  resolve: (lesson: number) => Promise<Answer<Lesson>>;
  cover: (lesson: number, teacher: number, date: string) => Promise<Answer<Cover>>;
  setPeriods: (periods: Period[]) => Promise<Answer<{ periods: Period[] }>>;
}

export function useSchoolTimetable(school: number, query: WeekQuery) {
  return useQuery({
    queryKey: [...key(school), 'week', query],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/timetable/', { params: { path: { school }, query } });
      if (error || !data) throw new Error('Could not load your school’s timetable.');
      return data;
    },
  });
}

/** The teachers free to cover a lesson on a date, those who teach its subject or class first. */
export function useSubstitutes(school: number, lesson: number | null, date: string) {
  return useQuery({
    queryKey: [...key(school), 'substitutes', lesson, date],
    enabled: lesson !== null,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/timetable/lessons/{id}/substitutes/', {
        params: { path: { school, id: lesson ?? 0 }, query: { date } },
      });
      // A refusal says why (the lesson has already been), so the page can.
      if (error) throw new Error(detailOf(error));
      if (!data) throw new Error('Could not find teachers free then.');
      return data.substitutes;
    },
  });
}

export function useTimetableActions(school: number): TimetableActions {
  const client = useQueryClient();
  return useMemo<TimetableActions>(() => {
    const done = async <T>(answer: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<Answer<T>> => {
      try {
        const { data, error, response } = await answer;
        if (error || !response.ok) return { error: detailOf(error) };
        await client.invalidateQueries({ queryKey: key(school) });
        return { data: (data ?? null) as T };
      } catch {
        return { error: SEND_FAILED };
      }
    };
    const path = { school };
    return {
      add: (lesson) => done(api.POST('/api/v1/schools/{school}/timetable/lessons/', { params: { path }, body: lesson as never })),
      edit: (id, change) => done(api.PATCH('/api/v1/schools/{school}/timetable/lessons/{id}/', { params: { path: { ...path, id } }, body: change })),
      remove: (id) => done(api.DELETE('/api/v1/schools/{school}/timetable/lessons/{id}/', { params: { path: { ...path, id } } })),
      duplicate: (id) => done(api.POST('/api/v1/schools/{school}/timetable/lessons/{id}/duplicate/', { params: { path: { ...path, id } } })),
      schedule: (what) => done(api.POST('/api/v1/schools/{school}/timetable/schedule/', { params: { path }, body: what })),
      autoSchedule: (what) => done(api.POST('/api/v1/schools/{school}/timetable/auto-schedule/', { params: { path }, body: what })),
      resolve: (lesson) => done(api.POST('/api/v1/schools/{school}/timetable/conflicts/{id}/resolve/', { params: { path: { ...path, id: lesson } } })),
      cover: (lesson, teacher, date) => done(api.POST('/api/v1/schools/{school}/timetable/lessons/{id}/covers/', { params: { path: { ...path, id: lesson } }, body: { teacher, date } })),
      setPeriods: (periods) => done(api.PUT('/api/v1/schools/{school}/timetable/periods/', { params: { path }, body: { periods } })),
    };
  }, [client, school]);
}
