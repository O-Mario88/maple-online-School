/**
 * A school's School Network profile (reference 6's institution page): its banner, name and actions,
 * the profile's tabs and what each shows, and the highlights beside them.
 */
import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';

import type { FeedPost, NavSection } from './feed';

export type ProfileTab = 'overview' | 'posts' | 'programs' | 'admissions' | 'jobs' | 'events' | 'gallery';

export interface SchoolProfile {
  /** Real builds: the listed school's id (for Apply and Follow); the sample has none. */
  id?: number;
  /** Whether the viewer already follows the school. */
  following?: boolean;
  slug: string;
  name: string;
  verified: boolean;
  kind: string;
  place: string;
  banner: Picture;
  crest: Picture;
  about: { title: string; body: string; chips: readonly { label: string; icon: IconName }[]; photo: Picture };
  highlights: readonly { value: string; label: string; icon: IconName }[];
  updates: readonly { title: string; ago: string; image: Picture }[];
  posts: readonly FeedPost[];
  programs: readonly { title: string; detail: string }[];
  admissions: { status: string; detail: string; steps: readonly string[] };
  jobs: readonly { title: string; meta: string }[];
  events: readonly { month: string; day: string; title: string; detail: string }[];
  gallery: readonly Picture[];
  /** The school's own menu when it views its own profile. */
  nav: readonly NavSection[];
}

export const PROFILE_TABS: readonly { key: ProfileTab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'posts', label: 'Posts' },
  { key: 'programs', label: 'Programs' },
  { key: 'admissions', label: 'Admissions' },
  { key: 'jobs', label: 'Teaching Opportunities' },
  { key: 'events', label: 'Events' },
  { key: 'gallery', label: 'Gallery' },
];
