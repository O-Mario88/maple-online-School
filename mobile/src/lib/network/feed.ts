/**
 * School Network's home feeds, one shape for every role (the Nov 2026 references 1–4): the navy
 * rail's menu, the hero, the composer, the feed tabs and posts, and the right column's cards. The
 * sample build fills it from the designs; real builds from the network API.
 */
import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';
import { formatCount } from '@/lib/shorts';

export type Tone = 'blue' | 'amber' | 'green' | 'teal' | 'rose';

/** What a tab shows: every post, or posts about one topic. */
export type Topic = 'following' | 'schools' | 'institutions' | 'primary' | 'secondary' | 'teachers' | 'learners' | 'learning' | 'events' | 'opportunities' | 'ideas' | 'resources' | 'collaborations' | 'my-school' | 'from-learners';
export type TabKey = 'all' | Topic;

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  href: string;
  count?: number;
  /** A school's crest instead of an icon (the rail's "My Network" school). */
  crest?: Picture;
}

export interface NavSection {
  title?: string;
  items: readonly NavItem[];
}

export interface FeedAuthor {
  name: string;
  verified?: boolean;
  /** "Teacher" chip beside the name. */
  badge?: string;
  /** The school, or the kind of institution ("Secondary School"). */
  context: string;
  avatar: Picture;
  school?: boolean;
  /** Real builds: the school's id, for following it. */
  schoolId?: number;
}

export interface Resource {
  name: string;
  size: string;
  kind: string;
}

export type PostMedia =
  | { kind: 'grid'; images: readonly Picture[]; caption?: string }
  | { kind: 'concept'; centre: string; nodes: readonly { label: string; tone: Tone }[]; resource: Resource }
  | { kind: 'resource'; resource: Resource; image?: Picture }
  | { kind: 'question'; answers: number; last: string; faces: readonly Picture[] }
  | { kind: 'image'; image: Picture }
  /** A teacher's own question: how many learners answered, and the way to their answers. */
  | { kind: 'responses'; count: number; action: string; image?: Picture }
  /** A school's teaching vacancy. */
  | { kind: 'vacancy'; title: string; meta: string; action: string };

export interface FeedPost {
  id: string;
  author: FeedAuthor;
  ago: string;
  /** Shows "+ Follow" for an author the viewer doesn't follow yet. */
  follow?: boolean;
  chip?: { label: string; icon: IconName; tone: Tone };
  title?: string;
  body: string;
  media?: PostMedia;
  reactions: number;
  comments: number;
  shares: number;
  topics: readonly Topic[];
  /** Real builds: what the viewer has already done with it. */
  liked?: boolean;
  saved?: boolean;
  following?: boolean;
}

export interface Stat {
  value: string;
  label: string;
  icon: IconName;
}

export interface SchoolCard {
  /** Real builds: the listed school's id (for Follow), and where each button goes by its label. */
  id?: number;
  go?: Readonly<Record<string, string>>;
  name: string;
  verified: boolean;
  kind: string;
  place: string;
  blurb: string;
  photo: Picture;
  crest: Picture;
  stats: readonly Stat[];
  /** The main button ("Apply Now", "Apply for a Teaching Position") and the links under it. */
  action: string;
  follow: boolean;
  links: readonly string[];
  featured?: boolean;
}

export type RailCard =
  | { kind: 'school'; school: SchoolCard }
  | { kind: 'people'; title: string; people: readonly { name: string; role: string; place: string; avatar: Picture }[] }
  | { kind: 'trending'; title: string; tags: readonly { tag: string; posts: number }[] }
  | { kind: 'suggested'; title: string; schools: readonly { name: string; kind: string; place?: string; note?: string; crest: Picture }[] }
  | { kind: 'events'; title: string; events: readonly { month: string; day: string; title: string; by: string }[] }
  | { kind: 'insights'; title: string; sub: string; stats: readonly { value: string; label: string; icon: IconName; change?: string }[] }
  | { kind: 'promo'; title: string; body: string; action: string; art?: Picture; icon?: IconName; eyebrow?: string }
  | { kind: 'pathway'; title: string; steps: readonly { label: string; sub: string; icon: IconName; crest?: Picture }[] }
  | { kind: 'checks'; title: string; items: readonly string[] }
  | { kind: 'jobs'; title: string; jobs: readonly { title: string; school: string; place?: string }[] };

export interface Hero {
  /** The title before the gold accent, and the accent; `break` puts the accent on its own line. */
  lead: string;
  accent: string;
  break?: boolean;
  sub: string;
  image: Picture;
  /** Ref 1: white action tiles along the bottom edge. */
  tiles?: readonly { label: string; sub?: string; icon: IconName }[];
  /** Refs 2–4: a list or a pipeline on the right. */
  side?: { kind: 'list' | 'pipeline'; items: readonly { label: string; icon: IconName }[] };
}

export interface FeedHome {
  role: 'learner' | 'parent' | 'teacher' | 'school';
  person: { name: string; role: string; avatar: Picture };
  /** The account in the top bar when it differs from the rail's (a school). */
  account?: { name: string; avatar: Picture; role?: string };
  /** Ref 2: the roles the person can switch between. */
  roles?: readonly { label: string; icon: IconName }[];
  nav: readonly NavSection[];
  railPromo?: { title: string; body?: string; checks?: readonly string[]; action?: string; art: Picture; icon?: IconName };
  search: string;
  create: boolean;
  hero: Hero;
  /** Refs 2 and 4: the row of cards under the hero. */
  cards?: readonly { title: string; sub: string; icon: IconName; tone: Tone }[];
  composer?: { placeholder: string; avatar: Picture; tools: readonly IconName[] };
  /** Ref 5's "My Classes" row between the cards and the tabs. */
  strip?: { title: string; link: string; items: readonly { title: string; sub: string; icon: IconName }[] };
  tabs: readonly { key: TabKey; label: string; icon?: IconName }[];
  /** The filter at the end of the tabs ("Following", "All Posts"). */
  filter?: string;
  posts: readonly FeedPost[];
  right: readonly RailCard[];
}

export interface PhotoGrid<T> {
  lead: T;
  side: readonly T[];
  more: number;
}

/** One large photo, up to two beside it, and how many more there are. */
export function gridOf<T>(images: readonly T[]): PhotoGrid<T> {
  return { lead: images[0], side: images.slice(1, 3), more: Math.max(0, images.length - 3) };
}

export function postsFor(posts: readonly FeedPost[], tab: TabKey): readonly FeedPost[] {
  return tab === 'all' ? posts : posts.filter((p) => p.topics.includes(tab));
}

export function trendLabel(n: number): string {
  return `${formatCount(n)} ${n === 1 ? 'post' : 'posts'}`;
}
