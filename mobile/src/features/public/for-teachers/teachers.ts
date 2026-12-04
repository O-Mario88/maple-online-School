/**
 * The public For Teachers page as the design draws it: the hero with its highlights, the feature strip,
 * why teach on Maple, the steps to start with a teacher's words, and the join banner. Real builds read
 * it from GET /api/v1/site/teachers/; the sample build passes mock/teachers.ts. Until Maple stores its
 * page a real build draws BUILT_IN_TEACHERS, which claims no teacher's words, earnings or video.
 */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import { ICON_NAMES, type IconName } from '@/lib/icons';

import type { AboutLink } from '../about/about';

type ApiTeachers = components['schemas']['SiteTeachers'];
type ApiLink = components['schemas']['SiteLink'];
type ApiCard = components['schemas']['SiteCard'];

export interface TeachersCard {
  icon: IconName;
  title: string;
  body: string;
}

export interface TeachersSection {
  title: string;
  items: readonly TeachersCard[];
}

export interface TeachersTestimonial {
  quote: string;
  name: string;
  role: string;
  photo: Picture | null;
  /** Maple checked this teacher's documents. */
  verified: boolean;
}

export interface TeachersPage {
  eyebrow: string;
  /** The title: its lead on the first line, then pre and the accent in gold. */
  headline: { lead: string; pre: string; accent: string };
  sub: string;
  photo: Picture | null;
  highlights: readonly string[];
  cta: AboutLink | null;
  second: AboutLink | null;
  features: readonly TeachersCard[];
  why: TeachersSection;
  steps: TeachersSection;
  testimonial: TeachersTestimonial | null;
  join: { title: string; body: string; cta: AboutLink | null };
}

const isIcon = (name: string): name is IconName => (ICON_NAMES as readonly string[]).includes(name);
const card = (c: ApiCard): TeachersCard => ({ icon: isIcon(c.icon) ? c.icon : 'check', title: c.title, body: c.body });

/** The page from the API; pictures are served from base, and a button stays only if served(href). */
export function teachersFromApi(api: ApiTeachers, base: string, served: (href: string) => boolean): TeachersPage {
  const picture = (url: string | null): Picture | null => (url ? { uri: `${base}${url}` } : null);
  const link = (l: ApiLink | null | undefined): AboutLink | null => (l && served(l.href) ? { label: l.label, href: l.href } : null);
  const q = api.testimonial;
  return {
    eyebrow: api.eyebrow,
    headline: api.headline,
    sub: api.sub,
    photo: picture(api.photo_url),
    highlights: api.highlights,
    cta: link(api.cta),
    second: link(api.second),
    features: api.features.map(card),
    why: { title: api.why.title, items: api.why.items.map(card) },
    steps: { title: api.steps.title, items: api.steps.items.map(card) },
    testimonial: q ? { quote: q.quote, name: q.name, role: q.role, photo: picture(q.photo_url), verified: q.verified } : null,
    join: { title: api.join.title, body: api.join.body, cta: link(api.join.cta) },
  };
}

/** A real build's For Teachers page until Maple stores one: what a Maple teacher account does today. */
export const BUILT_IN_TEACHERS: TeachersPage = {
  eyebrow: 'For Teachers',
  headline: { lead: 'Teach live, assign work', pre: 'and ', accent: 'track progress on Maple' },
  sub: 'Run your classes, share resources and stay connected with learners and families.',
  photo: null,
  highlights: ['Curriculum-aligned lessons', 'Live classes', 'Marking and report cards'],
  cta: { label: 'Apply to Teach', href: '/teachers/apply' },
  second: null,
  features: [
    { icon: 'book', title: 'Lesson Studio', body: 'Lesson plans, quizzes and assignments' },
    { icon: 'live', title: 'Live Classes', body: 'Teach your learners in real time' },
    { icon: 'chart', title: 'Markbook', body: 'Grade work and compile report cards' },
  ],
  why: {
    title: 'Why teach on Maple?',
    items: [
      { icon: 'layers', title: 'Curriculum Aligned', body: 'Publish lessons and assignments that follow your curriculum.' },
      { icon: 'live', title: 'Live Sessions', body: 'Schedule and host live classes for your enrolled learners.' },
      { icon: 'people', title: 'Families in the Loop', body: 'Learners and families see progress and reports as you publish them.' },
    ],
  },
  steps: {
    title: 'How to get started',
    items: [
      { icon: 'userPlus', title: 'Apply to teach', body: 'Create a teacher account and tell us what you teach.' },
      { icon: 'book', title: 'Build your lessons', body: 'Publish lesson plans, quizzes and assignments.' },
      { icon: 'screen', title: 'Teach and track', body: 'Host live classes, grade work and compile report cards.' },
    ],
  },
  testimonial: null,
  join: {
    title: 'Join a community of teachers',
    body: 'Educators, mentors and subject experts helping learners grow on Maple.',
    cta: { label: 'Apply to Teach Today', href: '/teachers/apply' },
  },
};
