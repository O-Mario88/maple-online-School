/**
 * Real builds' teacher and school spaces (references 5 and 6), drawn like the samples from the network
 * API: the frame's fixed copy (lib/network/frames.ts) with the person, their classes or school, their
 * posts and counts worked out from them. Numbers come only from what the API returns.
 */
import { iconArt, type Picture } from '@/components/picture';

import type { FeedHome, RailCard } from './feed';
import { feedHome, SPACE_FRAMES } from './frames';
import { type ApiNetPost, feedPostFrom } from './from-api';
import { liveRight } from './live-feed';

const PERSON = iconArt('person', 'slate');
const SCHOOL = iconArt('building', 'blue');
const STRIP_ROWS = 3;
const KIND_LABEL: Readonly<Record<string, string>> = { primary: 'Primary School', secondary: 'Secondary School' };

const isOpen = (p: ApiNetPost, now: Date) => !p.due_at || new Date(p.due_at) > now;
const n = (x: number) => x.toLocaleString('en-GB');

export interface TeacherParts {
  me: number;
  name: string;
  photo?: Picture;
  classes: readonly { id: number; title: string; class_level_name: string; subject_name: string }[];
  /** The learners' ids in each class (from its roster, which its teacher can read), by class id. */
  learners: Readonly<Record<number, readonly number[]>>;
  posts: readonly ApiNetPost[];
  /** All the teacher's own posts (the feed's tab "mine"), which the tiles count; else their posts on the feed's page. */
  own?: readonly ApiNetPost[];
  /** Unread conversations, for the menu's Messages. */
  unread?: number;
  apiBase: string;
  now: Date;
}

/** "32 learners" once the roster is in, else the class's level and subject. */
function classLine(c: TeacherParts['classes'][number], learners?: number): string {
  if (learners != null) return learners === 1 ? '1 learner' : `${n(learners)} learners`;
  return [c.class_level_name, c.subject_name].filter(Boolean).join(' · ');
}

/**
 * Participation in the teacher's questions: the answers in, out of one answer from each learner each question was
 * asked of (a class question's class, else all their learners), as a percentage (at most 100); a dash before
 * they have learners and a question.
 */
function participation(questions: readonly ApiNetPost[], classes: TeacherParts['learners'], learners: number): string {
  const asked = (q: ApiNetPost) => (q.scope === 'class' && q.class != null && classes[q.class] ? classes[q.class].length : learners);
  const expected = questions.reduce((sum, q) => sum + asked(q), 0);
  if (expected === 0) return '–';
  const answers = questions.reduce((sum, q) => sum + q.answers, 0);
  return `${Math.min(100, Math.round((100 * answers) / expected))}%`;
}

/** The teacher space's design: Teaching Opportunities, then Upcoming PD & Events, with no trending card. */
function teacherRail(cards: readonly RailCard[]): RailCard[] {
  const jobs = cards.filter((c) => c.kind === 'jobs');
  const events = cards.filter((c) => c.kind === 'events').map((c): RailCard => ({ ...c, title: 'Upcoming PD & Events' }));
  return [...jobs, ...events];
}

export function teacherSpaceFrom(x: TeacherParts): FeedHome {
  const own = x.own ?? x.posts.filter((p) => p.author.id === x.me);
  const questions = own.filter((p) => p.kind === 'question');
  const open = questions.filter((p) => isOpen(p, x.now));
  const first = x.name.trim().split(/\s+/)[0] ?? '';
  // A learner in two of the teacher's classes is still one learner.
  const learners = new Set(Object.values(x.learners).flat()).size;
  const welcome: RailCard = {
    kind: 'insights',
    title: `Welcome, ${first} 👋`,
    sub: 'Engage your learners, share ideas with fellow teachers, and access classroom resources.',
    stats: [
      { value: n(learners), label: 'My Learners', icon: 'people' },
      { value: n(open.length), label: 'Active Questions', icon: 'help' },
      { value: n(own.filter((p) => p.kind === 'project').length), label: 'Projects', icon: 'calendar' },
      { value: participation(questions, x.learners, learners), label: 'Participation', icon: 'chart' },
    ],
  };
  const strip = x.classes.length
    ? {
        title: 'My Classes',
        link: 'View All',
        items: x.classes.slice(0, STRIP_ROWS).map((c) => ({ title: c.title, sub: classLine(c, x.learners[c.id]?.length), icon: 'people' as const })),
      }
    : undefined;
  const teaching = x.posts.filter((p) => !p.school);
  return feedHome(SPACE_FRAMES.teacher, {
    person: { name: x.name, role: 'Teacher', avatar: x.photo ?? PERSON },
    ...(strip ? { strip } : {}),
    posts: teaching.map((p) => feedPostFrom(p, x.apiBase, x.now, x.me)),
    right: [welcome, ...teacherRail(liveRight('teacher', x.posts))],
    counts: { qa: open.length, messages: x.unread ?? 0 },
  });
}

export interface SchoolParts {
  school: { id: number; name: string; kind: string };
  /** Unread conversations, for the menu's Messages. */
  unread?: number;
  /** The school's own profile page, once it is listed on School Network. */
  profile?: string;
  posts: readonly ApiNetPost[];
  apiBase: string;
  now: Date;
}

export function schoolSpaceFrom(x: SchoolParts): FeedHome {
  const own = x.posts.filter((p) => p.school?.id === x.school.id);
  const reach: RailCard = {
    kind: 'insights',
    title: 'Your School at a Glance',
    sub: 'Your posts on School Network',
    stats: [
      { value: n(own.length), label: 'Posts', icon: 'edit' },
      { value: n(own.reduce((sum, p) => sum + p.likes, 0)), label: 'Reactions', icon: 'star' },
      { value: n(own.reduce((sum, p) => sum + p.comments, 0)), label: 'Comments', icon: 'chat' },
    ],
  };
  const pathway: RailCard = {
    kind: 'pathway',
    title: 'Our Education Pathway',
    steps: [
      { label: 'Primary Schools', sub: '(Feeder Partners)', icon: 'cap' },
      { label: x.school.name, sub: `(${KIND_LABEL[x.school.kind] ?? 'School'})`, icon: 'building' },
      { label: 'Higher Institutions', sub: '(University & Colleges)', icon: 'library' },
    ],
  };
  return feedHome(SPACE_FRAMES.school, {
    person: { name: x.school.name, role: 'School Admin', avatar: SCHOOL },
    account: { name: x.school.name, avatar: SCHOOL, role: 'School Account' },
    ...(x.profile ? { school: { name: x.school.name, href: x.profile } } : {}),
    posts: own.map((p) => feedPostFrom(p, x.apiBase, x.now)),
    right: [reach, ...liveRight('school', own).filter((c) => c.kind === 'events'), pathway],
    counts: { messages: x.unread ?? 0 },
  });
}
