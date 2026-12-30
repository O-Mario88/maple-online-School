/**
 * The learner's lessons at school in a week, from their classes' timetables (GET /api/v1/learner/timetable/), as the
 * Study Schedule draws a session. The design's own build has none: its sample is study only.
 */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import { mockData } from '@/lib/mock';

import { type WeekItem, WEEKDAYS, weekRange } from './schedule';

type Week = paths['/api/v1/learner/timetable/']['get']['responses']['200']['content']['application/json'];

const NONE: readonly WeekItem[] = [];

export function lessonSessions(week: Week): WeekItem[] {
  const { days } = weekRange(week.week_start, 0);
  return week.lessons.map((l) => ({
    day: WEEKDAYS[days.indexOf(l.date)],
    start: l.start,
    end: l.end,
    subject: l.name,
    topic: [l.class === l.name ? '' : l.class, l.room, l.teacher].filter(Boolean).join(' · ') || 'Lesson at school',
    kind: 'lesson',
  }));
}

/** The lessons of the week from the Monday given, and whether they couldn't be read. */
export function useClassLessons(weekStart: string): { sessions: readonly WeekItem[]; failed: boolean } {
  const found = useQuery({
    queryKey: ['learner', 'timetable', weekStart],
    enabled: !mockData(),
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/timetable/', { params: { query: { week: weekStart } } });
      if (error || !data) throw new Error('Could not load your class timetable.');
      return lessonSessions(data);
    },
  });
  return { sessions: found.data ?? NONE, failed: found.isError };
}
