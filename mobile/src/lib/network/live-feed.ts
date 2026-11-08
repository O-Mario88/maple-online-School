/** The parts of a real home feed worked out from its posts: the right column and where a new post goes. */
import { iconArt } from '@/components/picture';
import { MONTH_SHORT, schoolDay } from '@/lib/format/dates';

import type { RailCard } from './feed';
import type { NetPostInput } from './feed-queries';
import type { ApiNetPost } from './from-api';
import { homeClass } from './live-learning';

export type FeedRole = 'learner' | 'parent' | 'teacher' | 'school';

/** Which role's network a portal sees. */
export function feedRoleOf(portal: string): FeedRole {
  if (portal === 'teacher') return 'teacher';
  if (portal === 'school' || portal === 'command') return 'school';
  if (portal === 'parent') return 'parent';
  return 'learner';
}

const HASHTAG = /#[A-Za-z][A-Za-z0-9_]*/g;
const TRENDING_ROWS = 5;
const EVENT_ROWS = 3;
const JOB_ROWS = 3;

/** Hashtags by how many posts use them (case-insensitive, first spelling kept), most used first. */
function trends(posts: readonly ApiNetPost[]): { tag: string; posts: number }[] {
  const counts = new Map<string, { tag: string; posts: number }>();
  for (const p of posts) {
    const tags = new Set((p.body.match(HASHTAG) ?? []).map((t) => t.toLowerCase()));
    for (const lower of tags) {
      const first = (p.body.match(HASHTAG) ?? []).find((t) => t.toLowerCase() === lower) ?? lower;
      const row = counts.get(lower) ?? { tag: first, posts: 0 };
      counts.set(lower, { ...row, posts: row.posts + 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.posts - a.posts).slice(0, TRENDING_ROWS);
}

export function dayParts(iso: string): { month: string; day: string } {
  const [, m, d] = schoolDay(iso).split('-').map(Number);
  return { month: MONTH_SHORT[m - 1].toUpperCase(), day: String(d) };
}

/** Who an event or job is from: the school, Maple itself for its own team's, else the person. */
const by = (p: ApiNetPost) => p.school?.name ?? (p.author.role === 'admin' ? 'Maple School Network' : p.author.name);

/** The right column's data cards for a role, from what its feed holds; a card with nothing is left out. */
export function liveRight(role: FeedRole, posts: readonly ApiNetPost[]): RailCard[] {
  const out: RailCard[] = [];
  const events = posts.filter((p) => p.kind === 'event' && p.due_at).slice(0, EVENT_ROWS);
  if (events.length) out.push({ kind: 'events', title: 'Upcoming Events', events: events.map((p) => ({ ...dayParts(p.due_at as string), title: p.title || p.body, by: by(p) })) });
  const jobs = role === 'teacher' ? posts.filter((p) => p.kind === 'vacancy').slice(0, JOB_ROWS) : [];
  if (jobs.length) out.push({ kind: 'jobs', title: 'Teaching Opportunities', jobs: jobs.map((p) => ({ title: p.title || p.body, school: by(p) })) });
  const tags = trends(posts);
  if (tags.length) out.push({ kind: 'trending', title: role === 'teacher' ? 'Popular in Teaching' : 'Trending in Education', tags });
  return out;
}

const PEOPLE_ROWS = 3;
const TEACHER_ART = iconArt('person', 'slate');

/**
 * "People to Connect With" for a learner: their own class teachers, once each, at the class's school.
 * Other learners stay out (their names are for their teachers and class), so Connect invites to a study group.
 */
export function teachersToMeet(
  classes: readonly { institution: number; teacher_name: string }[],
  schools: readonly { institution_id: number; institution_name: string }[],
): RailCard | null {
  const seen = new Map<string, string>();
  for (const c of classes) {
    if (!c.teacher_name || seen.has(c.teacher_name)) continue;
    seen.set(c.teacher_name, schools.find((m) => m.institution_id === c.institution)?.institution_name ?? '');
  }
  const people = [...seen].slice(0, PEOPLE_ROWS).map(([name, place]) => ({ name, role: 'Teacher', place, avatar: TEACHER_ART }));
  return people.length ? { kind: 'people', title: 'People to Connect With', people } : null;
}

export interface Places {
  classes: readonly { id: number; institution: number; class_level: number }[];
  /** Schools the person leads (and so posts for). */
  leads: readonly number[];
}

/**
 * Where the composer's post goes: a learner's to their own level at their school (held for a moderator),
 * a teacher's to the teacher network, a school's to everyone. Parents don't post; null.
 */
export function draftFor(role: FeedRole, places: Places): Pick<NetPostInput, 'kind' | 'scope' | 'school' | 'level' | 'as_school'> | null {
  if (role === 'learner') {
    const c = homeClass(places.classes);
    return c ? { kind: 'post', scope: 'school_level', school: c.institution, level: c.class_level } : null;
  }
  if (role === 'teacher') return { kind: 'post', scope: 'teachers' };
  if (role === 'school' && places.leads[0] != null) return { kind: 'post', scope: 'public', as_school: places.leads[0] };
  return null;
}
