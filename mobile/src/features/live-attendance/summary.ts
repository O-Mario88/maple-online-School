/**
 * Live-class attendance totals (Edwin, 15 Dec 2026): how many live classes were held, how many attendances and how
 * many different learners, by day, week or month, and split by class, level, subject and teacher. Read from the API's
 * live-session/attendance-summary/, which scopes them to the viewer (a teacher's own classes, a leader's school).
 */
import type { components } from '@/lib/api/schema';

export type AttendanceSummary = components['schemas']['LiveAttendanceSummary'];
export type AttendancePeriod = AttendanceSummary['period'];
export type AttendanceGrouping = keyof AttendanceSummary['groups'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const CURRENT: Record<AttendancePeriod, string> = { day: 'Today', week: 'This week', month: 'This month' };
const UNIT: Record<AttendancePeriod, string> = { day: 'days', week: 'weeks', month: 'months' };

export interface AttendanceFigures {
  label: string;
  classes: number;
  attendances: number;
  learners: number;
}

export interface AttendanceView {
  current: AttendanceFigures;
  range: AttendanceFigures;
  /** Attendances per class over the range, one decimal; null when no class was held. */
  perClass: string | null;
  bars: { label: string; attendances: number; share: number }[];
}

/** A bucket's first day (YYYY-MM-DD, Kampala) as people say it. */
export function bucketLabel(period: AttendancePeriod, start: string): string {
  const [y, m, d] = start.split('-').map(Number);
  const month = MONTHS[m - 1];
  if (period === 'month') return `${month} ${y}`;
  if (period === 'week') return `Week of ${d} ${month}`;
  const weekday = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday} ${d} ${month}`;
}

export function summaryView(s: AttendanceSummary): AttendanceView {
  const last = s.buckets[s.buckets.length - 1];
  const busiest = Math.max(1, ...s.buckets.map((b) => b.attendances));
  return {
    current: { label: CURRENT[s.period], classes: last?.classes ?? 0, attendances: last?.attendances ?? 0, learners: last?.learners ?? 0 },
    range: { label: `Last ${s.buckets.length} ${UNIT[s.period]}`, classes: s.total_classes, attendances: s.total_attendances, learners: s.total_learners },
    perClass: s.total_classes > 0 ? (s.total_attendances / s.total_classes).toFixed(1) : null,
    bars: s.buckets.map((b) => ({ label: bucketLabel(s.period, b.start), attendances: b.attendances, share: b.attendances / busiest })),
  };
}
