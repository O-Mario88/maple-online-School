/** The parts of a real home feed worked out from its posts: the right column and where a new post goes. */
import { iconArt } from '@/components/picture';
import { apiLink } from '@/lib/api/api-url';
import type { components } from '@/lib/api/schema';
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

/**
 * What a learner meets in their learning space (My Network) rather than on their home feed, as their designs
 * show: their level's questions and projects, and their own class's and school level's posts.
 */
const LEARNING_SPACE_KINDS: readonly string[] = ['question', 'project'];
const LEARNING_SPACE_SCOPES: readonly string[] = ['class', 'school_level'];

/**
 * The posts a role's home feed shows; a learner's learning-space posts stay in their learning space. What a learner
 * wrote is always here, its writer's own included: the learning space has no place for it.
 */
export function homePosts(role: FeedRole, posts: readonly ApiNetPost[]): ApiNetPost[] {
  if (role !== 'learner') return [...posts];
  return posts.filter((p) => !LEARNING_SPACE_KINDS.includes(p.kind) && (p.author.role === 'student' || !LEARNING_SPACE_SCOPES.includes(p.scope)));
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

type Tag = { tag: string; posts: number };

/**
 * The right column's data cards for a role, from what its feed holds and, when given, Maple's own hashtag
 * counts; a card with nothing is left out. A learner's has no events card: their design lists events under Events.
 */
export function liveRight(role: FeedRole, posts: readonly ApiNetPost[], trending?: readonly Tag[]): RailCard[] {
  const out: RailCard[] = [];
  const events = role === 'learner' ? [] : posts.filter((p) => p.kind === 'event' && p.due_at).slice(0, EVENT_ROWS);
  if (events.length) out.push({ kind: 'events', title: 'Upcoming Events', events: events.map((p) => ({ ...dayParts(p.due_at as string), title: p.title || p.body, by: by(p) })) });
  const jobs = role === 'teacher' ? posts.filter((p) => p.kind === 'vacancy').slice(0, JOB_ROWS) : [];
  if (jobs.length) out.push({ kind: 'jobs', title: 'Teaching Opportunities', jobs: jobs.map((p) => ({ title: p.title || p.body, school: by(p) })) });
  const tags = trending ?? trends(posts);
  if (tags.length) out.push({ kind: 'trending', title: role === 'teacher' ? 'Popular in Teaching' : 'Trending in Education', tags });
  return out;
}

const PERSON_ART = iconArt('person', 'slate');
type ApiPerson = components['schemas']['NetworkPerson'];

/**
 * "People to Connect With" for a learner: learners and teachers at their level in other schools, as Maple
 * suggests them. Connect invites them to a study group; it never opens a private message.
 */
export function peopleToMeet(people: readonly ApiPerson[], apiBase: string): RailCard | null {
  if (!people.length) return null;
  return {
    kind: 'people',
    title: 'People to Connect With',
    people: people.map((p) => ({ name: p.name, role: p.role, place: p.place, avatar: p.photo ? { uri: apiLink(p.photo, apiBase) } : PERSON_ART })),
  };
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
