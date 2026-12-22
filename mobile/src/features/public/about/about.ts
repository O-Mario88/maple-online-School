/**
 * The public About page as the design draws it: the hero and Maple's figures, the mission, vision and
 * values, the reach panel, why Maple, the partners strip and the join banner. Real builds read it from
 * GET /api/v1/site/about/ (figures counted there); the sample build passes mock/about.ts. Until Maple
 * stores its page a real build draws BUILT_IN_ABOUT, which claims no figures, partners or reach.
 */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import { ICON_NAMES, type IconName } from '@/lib/icons';

import { twoFigures } from '../home/site-home';

type ApiAbout = components['schemas']['SiteAbout'];
type ApiLink = components['schemas']['SiteLink'];

export interface AboutLink {
  label: string;
  href: string;
}

export interface AboutStat {
  /** What Maple counts for it: learners, schools, resources, countries or teachers. */
  metric: string;
  value: string;
  label: string;
  icon: IconName;
}

export interface AboutWords {
  title: string;
  body: string;
}

export interface AboutImpact {
  eyebrow: string;
  title: string;
  body: string;
  map: Picture | null;
  link: AboutLink | null;
}

export interface AboutPartner {
  name: string;
  detail: string;
  logo: Picture | null;
  /** The logo already spells the name, so the name isn't written beside it. */
  wordmark: boolean;
}

export interface AboutPage {
  eyebrow: string;
  /** The title: its lead on the first line, then pre and the accent in gold. */
  headline: { lead: string; pre: string; accent: string };
  sub: string;
  photo: Picture | null;
  cta: AboutLink | null;
  second: AboutLink | null;
  stats: readonly AboutStat[];
  mission: AboutWords;
  vision: AboutWords;
  values: { title: string; items: readonly { label: string; icon: IconName }[] };
  impact: AboutImpact | null;
  why: { eyebrow: string; cards: readonly { icon: IconName; title: string; body: string }[] };
  partners: { title: string; items: readonly AboutPartner[]; link: AboutLink | null };
  join: { title: string; body: string; cta: AboutLink | null };
}

const HUNDRED = 100;

/** An About figure as its design writes them: 12, then hundreds and up rounded down to two figures with a plus, 1,200+. */
export function aboutFigure(n: number): string {
  return n < HUNDRED ? String(n) : `${twoFigures(n).toLocaleString('en-US')}+`;
}

const isIcon = (name: string): name is IconName => (ICON_NAMES as readonly string[]).includes(name);
const icon = (name: string, fallback: IconName): IconName => (isIcon(name) ? name : fallback);

/** The page from the API; pictures are served from base, and a button stays only if served(href). */
export function aboutFromApi(api: ApiAbout, base: string, served: (href: string) => boolean): AboutPage {
  const picture = (url: string | null): Picture | null => (url ? { uri: `${base}${url}` } : null);
  const link = (l: ApiLink | null | undefined): AboutLink | null => (l && served(l.href) ? { label: l.label, href: l.href } : null);
  const i = api.impact;
  return {
    eyebrow: api.eyebrow,
    headline: api.headline,
    sub: api.sub,
    photo: picture(api.photo_url),
    cta: link(api.cta),
    second: link(api.second),
    stats: api.stats.map((s) => ({ metric: s.metric, value: aboutFigure(s.value), label: s.label, icon: icon(s.icon, 'globe') })),
    mission: api.mission,
    vision: api.vision,
    values: { title: api.values.title, items: api.values.items.map((v) => ({ label: v.label, icon: icon(v.icon, 'check') })) },
    impact: i.title ? { eyebrow: i.eyebrow, title: i.title, body: i.body, map: picture(i.map_url), link: link(i.link) } : null,
    why: { eyebrow: api.why.eyebrow, cards: api.why.cards.map((c) => ({ icon: icon(c.icon, 'check'), title: c.title, body: c.body })) },
    partners: {
      title: api.partners.title,
      items: api.partners.items.map((p) => ({ name: p.name, detail: p.detail, logo: picture(p.logo_url), wordmark: p.wordmark })),
      link: link(api.partners.link),
    },
    join: { title: api.join.title, body: api.join.body, cta: link(api.join.cta) },
  };
}

/** A real build's About until Maple stores its page: Maple's own words, and no figures, partners or reach. */
export const BUILT_IN_ABOUT: AboutPage = {
  eyebrow: 'About Maple Online School',
  headline: { lead: 'Quality education.', pre: 'Real progress. ', accent: 'A brighter future.' },
  sub: 'Maple Global Online School brings great teachers and exam-ready lessons to every learner, wherever they live and whatever their connection.',
  photo: null,
  cta: { label: 'Start Free Trial', href: '/sign-up' },
  second: { label: 'Contact Sales', href: '/help' },
  stats: [],
  mission: { title: 'Our Mission', body: 'To deliver accessible, high-quality, and exam-ready learning that empowers every learner to achieve their full potential.' },
  vision: { title: 'Our Vision', body: 'A world where every learner, in every community, can access the education, support, and opportunities to succeed.' },
  values: {
    title: 'Our Values',
    items: [
      { label: 'Learner First', icon: 'people' },
      { label: 'Safety & Trust', icon: 'shield' },
      { label: 'Excellence', icon: 'chart' },
      { label: 'Inclusion', icon: 'hand' },
      { label: 'Sustainability', icon: 'leaf' },
    ],
  },
  impact: null,
  why: {
    eyebrow: 'Why Maple Online School',
    cards: [
      { icon: 'screen', title: 'Flexible & Accessible', body: 'Learn anytime, anywhere, even on low data.' },
      { icon: 'layers', title: 'Curriculum Aligned', body: 'Content tailored to national and regional curriculums.' },
      { icon: 'people', title: 'Teacher & School Support', body: 'Tools and resources for effective teaching and school management.' },
      { icon: 'chart', title: 'Measurable Progress', body: 'Track learning, practice, and exam readiness with clear insights.' },
    ],
  },
  partners: { title: 'Trusted by leading education partners', items: [], link: null },
  join: {
    title: 'Join a growing learning community',
    body: 'Be part of a trusted, innovative, and inclusive online school that’s shaping brighter futures across Africa and beyond.',
    cta: { label: 'Get Started Today', href: '/sign-up' },
  },
};
