/**
 * A real learner's School Network learning space, drawn like the sample (references 5 and 6) from the
 * network API: their level's posts, their class, and today's ticks and badges from what they've done.
 * Classmates' names and faces stay private (the class roster is for staff), so the class card names the
 * teacher instead.
 */
import { iconArt, type Picture } from '@/components/picture';

import { type ApiNetPost, learnerItemFrom } from './from-api';
import type { FeedItem, LearnerNetworkHome, NetQuestion } from './learner-home';

const PERSON = iconArt('person', 'slate');

export interface LearningParts {
  name: string;
  photo?: Picture;
  /** The design's hero photo (the page passes the asset). */
  hero: Picture;
  school: string;
  cls: { title: string; class_level_name: string; teacher_name: string } | null;
  posts: readonly ApiNetPost[];
  apiBase: string;
  now: Date;
}

/** "Daniel Okello" → "Daniel O.". */
function shortName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : (first ?? '');
}

const isOpen = (q: NetQuestion, now: Date) => !q.mine?.answered && (!q.due || new Date(q.due) > now);

export function learnerSpaceFrom(x: LearningParts): LearnerNetworkHome {
  const feed = x.posts.map((p) => learnerItemFrom(p, x.apiBase, x.now)).filter((i): i is FeedItem => i != null);
  const open = feed.filter((i): i is NetQuestion => i.kind === 'question' && isOpen(i, x.now));
  const did = (k: keyof NonNullable<FeedItem['mine']>) => feed.some((i) => i.mine?.[k]);
  const answered = did('answered');
  const joined = did('joined');
  const level = x.cls?.class_level_name ?? '';
  return {
    learner: { name: x.name, short: shortName(x.name), level, avatar: x.photo ?? PERSON },
    school: x.school,
    hero: x.hero,
    openQuestions: open.length,
    questionsForMe: open.filter((q) => q.author.badge === 'Teacher').length,
    className: level ? `My Class – ${level}` : 'My Class',
    ...(x.cls ? { teacher: x.cls.teacher_name } : {}),
    classmates: { faces: [], more: 0 },
    feed,
    today: [
      { label: 'Ask & Answer Questions', done: answered },
      { label: 'Work on Projects', done: joined },
      { label: 'Share Helpful Notes', done: did('helpful') },
      { label: 'Save Resources', done: did('saved') },
    ],
    badges: [
      { label: 'Active Learner', icon: 'award', earned: answered },
      { label: 'Project Contributor', icon: 'trophy', earned: joined },
      { label: 'Helpful Classmate', icon: 'star', earned: did('helpful') },
    ],
  };
}

/**
 * The learner's own class: the one at their highest level (Uganda's class level ids run P1 → S6), first
 * listed on a tie. Older lower-level classes and extra classes stay in their list but aren't "My Class".
 */
export function homeClass<T extends { id: number; class_level: number }>(classes: readonly T[]): T | undefined {
  return classes.reduce<T | undefined>((best, c) => (!best || c.class_level > best.class_level || (c.class_level === best.class_level && c.id < best.id) ? c : best), undefined);
}
