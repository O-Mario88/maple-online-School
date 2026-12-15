/**
 * A real learner's School Network learning space, drawn like the sample (references 5 and 6) from the
 * network API: their level's posts, their class with their classmates' faces (never names), and today's
 * ticks and badges from what Maple records they did.
 */
import { iconArt, type Picture } from '@/components/picture';
import { apiLink } from '@/lib/api/api-url';
import type { components } from '@/lib/api/schema';

import { type ApiNetPost, learnerItemFrom } from './from-api';
import type { FeedItem, LearnerNetworkHome, NetQuestion } from './learner-home';

const PERSON = iconArt('person', 'slate');

type LearningSpace = components['schemas']['NetworkLearning'];

export interface LearningParts {
  name: string;
  photo?: Picture;
  /** The design's hero photo (the page passes the asset). */
  hero: Picture;
  school: string;
  cls: { title: string; class_level_name: string; teacher_name: string } | null;
  posts: readonly ApiNetPost[];
  /** The class card's classmates, today's ticks and badges, from the API. */
  space: LearningSpace;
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
  const { classmates, today, badges } = x.space;
  const level = x.cls?.class_level_name ?? '';
  return {
    learner: { name: x.name, short: shortName(x.name), level, avatar: x.photo ?? PERSON },
    school: x.school,
    hero: x.hero,
    openQuestions: open.length,
    questionsForMe: open.filter((q) => q.author.badge === 'Teacher').length,
    className: level ? `My Class – ${level}` : 'My Class',
    ...(x.cls ? { teacher: x.cls.teacher_name } : {}),
    classmates: { faces: classmates.faces.map((f) => ({ uri: apiLink(f, x.apiBase) })), more: Math.max(0, classmates.count - classmates.faces.length) },
    feed,
    today: [
      { label: 'Ask & Answer Questions', done: today.answered },
      { label: 'Work on Projects', done: today.projects },
      { label: 'Work with Teachers', done: today.teachers },
      { label: 'Join Study Groups', done: today.groups },
    ],
    badges: [
      { label: 'Active Learner', icon: 'award', earned: badges.active },
      { label: 'Helpful Answerer', icon: 'star', earned: badges.helpful },
      { label: 'Project Contributor', icon: 'trophy', earned: badges.projects },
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
