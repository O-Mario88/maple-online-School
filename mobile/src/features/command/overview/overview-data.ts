/**
 * Maps Maple Command › Executive Overview API responses (`GET /api/v1/command/overview/`) onto
 * the shape expected by `OverviewDesk` / `OverviewPhone`.
 */
import type { OverviewMetrics } from '@/features/command/views/OverviewViews';
import type { Tone } from '@/features/portal/tokens';
import type { IconName } from '@/lib/icons';

export interface ApiOverviewPage {
  north_star: { label: string; value: string; delta: string; from: string; icon: string; tone: string }[];
  signups: {
    visited: number;
    started: number;
    completed: number;
    visitors: number[];
    started_daily: number[];
    completed_daily: number[];
    conversion: number[];
    windows: string[];
  };
  cohorts: { cohort: string; size: number; d1: number; d7: number; d30: number | null }[];
  cohort_windows: string[];
  live: {
    in_progress: number;
    teaching: number;
    upcoming: number;
    ended: number;
    classes: { title: string; teacher: string; students: number; progress: number; photo: string }[];
  };
  regions: { country: string; code: string; users: number; growth: string }[];
  gmv: {
    total: number;
    delta: string;
    months: string[];
    tuition: number[];
    resources: number[];
    other: number[];
    windows: string[];
  };
  activity: { title: string; body: string; when: string; icon: string; tone: string }[];
  updated: string;
  periods: string[];
  ranges: string[];
}

const TONES_SET = new Set<Tone>(['blue', 'red', 'orange', 'purple', 'green', 'grey']);
const safeTone = (t: string): Tone => (TONES_SET.has(t as Tone) ? (t as Tone) : 'blue');

function resolvePhoto(photo: string, apiBase: string): string {
  if (!photo) return '';
  if (photo.startsWith('http://') || photo.startsWith('https://')) return photo;
  return `${apiBase.replace(/\/$/, '')}${photo.startsWith('/') ? '' : '/'}${photo}`;
}

export function overviewBooks(api: ApiOverviewPage, apiBase: string): { overview: OverviewMetrics; ranges: readonly string[] } {
  const s = api.signups;
  const overview: OverviewMetrics = {
    northStar: (api.north_star ?? []).map((k) => ({
      label: k.label,
      value: k.value,
      delta: k.delta,
      from: k.from,
      icon: k.icon as IconName,
      tone: safeTone(k.tone),
    })),
    signups: {
      visited: s?.visited ?? 0,
      started: s?.started ?? 0,
      completed: s?.completed ?? 0,
      visitors: s?.visitors ?? [],
      startedDaily: s?.started_daily ?? [],
      completedDaily: s?.completed_daily ?? [],
      conversion: s?.conversion ?? [],
      windows: s?.windows?.length ? s.windows : ['Last 30 Days', 'Last 7 Days', 'Last 90 Days'],
    },
    cohorts: api.cohorts ?? [],
    cohortWindows: api.cohort_windows?.length ? api.cohort_windows : ['Signups from Oct 2026', 'Signups from Sep 2026'],
    live: {
      inProgress: api.live?.in_progress ?? 0,
      teaching: api.live?.teaching ?? 0,
      upcoming: api.live?.upcoming ?? 0,
      ended: api.live?.ended ?? 0,
      classes: (api.live?.classes ?? []).map((cls) => ({
        title: cls.title,
        teacher: cls.teacher,
        students: cls.students,
        progress: cls.progress,
        photo: resolvePhoto(cls.photo, apiBase),
      })),
    },
    regions: api.regions ?? [],
    gmv: {
      total: api.gmv?.total ?? 0,
      delta: api.gmv?.delta ?? '0%',
      months: api.gmv?.months ?? [],
      tuition: api.gmv?.tuition ?? [],
      resources: api.gmv?.resources ?? [],
      other: api.gmv?.other ?? [],
      windows: api.gmv?.windows?.length ? api.gmv.windows : ['Last 6 Months', 'Last 12 Months'],
    },
    activity: (api.activity ?? []).map((a) => ({
      title: a.title,
      body: a.body,
      when: a.when,
      icon: a.icon as IconName,
      tone: safeTone(a.tone),
    })),
    updated: api.updated || 'Just now',
    periods: api.periods?.length ? api.periods : ['This Month', 'Last Month', 'This Quarter'],
  };
  const ranges = api.ranges?.length
    ? api.ranges
    : ['Oct 1, 2026 – Oct 31, 2026', 'Sep 1, 2026 – Sep 30, 2026', 'Jul 1, 2026 – Sep 30, 2026'];
  return { overview, ranges };
}
