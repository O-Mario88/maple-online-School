/**
 * How Maple's operational layer reads on the dashboards (teachers, school leaders, parents): a risk tier
 * in plain words, why in one line, and what a suggestion proposes. Everything here is worded from the
 * numbers the API recorded; nothing is invented. Learners never see any of it (their dashboard shows
 * study material only, from /api/v1/library/study-next/).
 */
import type { BadgeTone } from '@/components/ui/primitives';
import { formatMoney } from '@/lib/finance/fees';

export type Tier = 'low' | 'watch' | 'high' | 'critical';

const TIERS: Readonly<Record<Tier, { label: string; tone: BadgeTone }>> = {
  low: { label: 'On track', tone: 'good' },
  watch: { label: 'Keep an eye on', tone: 'info' },
  high: { label: 'Needs support', tone: 'warning' },
  critical: { label: 'Needs support now', tone: 'danger' },
};

export function tierView(tier: string): { label: string; tone: BadgeTone } {
  return TIERS[tier as Tier] ?? TIERS.low;
}

type Driver = { points?: number } & Record<string, unknown>;
type Drivers = Partial<Record<'assessment' | 'attendance' | 'submissions' | 'topics', Driver>>;

const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
const adds = (d: Driver | undefined): d is Driver => num(d?.points) > 0;

/** Why a learner is flagged, from the drivers that added points, most weighty first. */
export function whyLine(raw: unknown): string {
  const d = (raw ?? {}) as Drivers;
  const parts: string[] = [];
  if (adds(d.attendance)) parts.push(`Absent ${num(d.attendance.absent)} of ${num(d.attendance.days)} days`);
  if (adds(d.submissions)) parts.push(`${num(d.submissions.missing)} of ${num(d.submissions.due)} pieces of work missing`);
  if (adds(d.assessment)) parts.push(`Marks averaging ${Math.round(num(d.assessment.recent_avg))}%`);
  if (adds(d.topics)) parts.push(`${num(d.topics.failing_streak)} topic tests failed in a row`);
  return parts.join(' · ');
}

export interface SuggestionView {
  title: string;
  detail: string;
  lines: string[];
  /** For tutors: each one the parent can book. */
  choices: { id: number; label: string }[];
}

type Payload = Record<string, unknown>;
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const list = (v: unknown): Payload[] => (Array.isArray(v) ? (v as Payload[]) : []);

function tutorLine(t: Payload): string {
  const reviews = num(t.reviews) > 0 ? `★ ${num(t.rating).toFixed(1)} (${num(t.reviews)})` : 'No reviews yet';
  return `${text(t.name)} · ${formatMoney(num(t.price_minor), text(t.currency) || 'UGX')} for ${num(t.minutes)} min · ${reviews}`;
}

/** A suggestion's title, its reason, and the items it lists. */
export function suggestionView(type: string, raw: unknown): SuggestionView {
  const p = (raw ?? {}) as Payload;
  switch (type) {
    case 'remedial_set':
      return { title: `Remedial set: ${text(p.topic)}`, detail: text(p.reason), lines: list(p.items).map((i) => text(i.title)), choices: [] };
    case 'intervention':
      return {
        title: p.reason === 'attendance' ? 'Attendance check-in' : 'Missing work check-in',
        detail: [text(p.detail), text(p.action)].filter(Boolean).join(' '),
        lines: [],
        choices: [],
      };
    case 'marketplace_tutor':
      return { title: `Tutors for ${text(p.subject)}`, detail: text(p.reason), lines: [], choices: list(p.tutors).map((t) => ({ id: num(t.id), label: tutorLine(t) })) };
    default:
      return { title: 'Suggestion', detail: text(p.reason), lines: [], choices: [] };
  }
}

/** Each learner once, at their worst: a learner at two schools has a snapshot at each (the list is worst first). */
export function worstPerLearner<T extends { student: { id: number } }>(list: readonly T[]): T[] {
  const seen = new Set<number>();
  return list.filter((r) => (seen.has(r.student.id) ? false : (seen.add(r.student.id), true)));
}
