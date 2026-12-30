/**
 * The days of the learner's follow-up plans in a week (GET /api/v1/learner/follow-up-days/), as the Study Schedule draws
 * them. The design's own build has none: its sample is study only.
 */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import { mockData } from '@/lib/mock';

import { type DueDay, WEEKDAYS, weekRange } from './schedule';

type Week = paths['/api/v1/learner/follow-up-days/']['get']['responses']['200']['content']['application/json'];
type Kind = Week['days'][number]['kind'];

const NONE: readonly DueDay[] = [];

const NAMES: Readonly<Record<Kind, string>> = {
  video: 'Video lesson',
  book: 'Reading',
  exercise: 'Exercise',
  squad: 'Study Squad',
  task: 'Independent check',
  retention: 'Second independent check',
};

export function followUpDays(week: Week): DueDay[] {
  const { days } = weekRange(week.week_start, 0);
  return week.days.map((d) => ({
    day: WEEKDAYS[days.indexOf(d.date)],
    start: '',
    end: '',
    subject: d.subject,
    topic: [NAMES[d.kind], d.title].filter(Boolean).join(': '),
    kind: 'due',
    link: d.link,
    opens: d.kind === 'task' || d.kind === 'retention',
  }));
}

/** The follow-up days of the week from the Monday given, and whether they couldn't be read. */
export function useFollowUpDays(weekStart: string): { days: readonly DueDay[]; failed: boolean } {
  const found = useQuery({
    queryKey: ['learner', 'follow-up-days', weekStart],
    enabled: !mockData(),
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/follow-up-days/', { params: { query: { week: weekStart } } });
      if (error || !data) throw new Error('Could not load your follow-up work.');
      return followUpDays(data);
    },
  });
  return { days: found.data ?? NONE, failed: found.isError };
}
