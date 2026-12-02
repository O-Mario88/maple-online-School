/**
 * The For Schools page as the Dec 2026 reference draws it, on what Maple can show: the hero, the
 * feature tiles, a cost calculator priced from the school plans on sale, sample schemes of work from
 * the curriculum, and the 15-minute setup. Real builds read it from GET /api/v1/site/schools/; the
 * sample build passes mock/schools.ts. No results, customers or returns are claimed.
 */
import type { Href } from 'expo-router';

import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import { ICON_NAMES, type IconName } from '@/lib/icons';

type ApiSchools = components['schemas']['SiteSchools'];

/** The tints a feature tile may take. */
export const TINTS = ['blue', 'red', 'green', 'orange'] as const;
export type Tint = (typeof TINTS)[number];

/** The most students the calculator prices: past this, a school talks to Maple. */
export const MAX_STUDENTS = 100_000;

export interface SchoolsFeature {
  icon: IconName;
  tint: Tint;
  title: string;
  detail: string;
}

export interface SchoolsCalculator {
  title: string;
  sub: string;
  studentsLabel: string;
  students: number;
  button: string;
  note: string;
}

export interface SchoolPlan {
  id: string;
  name: string;
  /** The price per learner for a month, in the currency's smallest unit. */
  monthly: number;
  currency: string;
  blurb: string;
}

export interface SchemeTopic {
  position: number;
  title: string;
  objectives: readonly string[];
}

/** One education level's sample scheme of work. */
export interface Scheme {
  track: string;
  country: string;
  level: string;
  className: string;
  subject: string;
  topics: readonly SchemeTopic[];
}

export interface SchoolsPage {
  eyebrow: string;
  /** The title's lines, separated by new lines; `highlight` is drawn in blue. */
  title: string;
  highlight: string;
  sub: string;
  promises: readonly string[];
  photo: Picture | null;
  note: Picture | null;
  features: readonly SchoolsFeature[];
  calculator: SchoolsCalculator;
  plans: readonly SchoolPlan[];
  preview: { title: string; sub: string };
  schemes: readonly Scheme[];
  setup: { title: string; sub: string; steps: readonly { title: string; detail: string }[]; cta: string };
  /** The Maple page that books a demo, when Maple has one. */
  demo: { label: string; href: Href } | null;
}

const isIcon = (name: string): name is IconName => (ICON_NAMES as readonly string[]).includes(name);
const isTint = (name: string): name is Tint => (TINTS as readonly string[]).includes(name);

/** A Maple page: never a script or another site. */
const MAPLE_PATH = /^\/[a-z0-9][a-z0-9/_-]*$/;

/** The page from the API; pictures are served from base, unknown icons and tints fall back to plain ones. */
export function schoolsFromApi(api: ApiSchools, base: string): SchoolsPage {
  const c = api.calculator;
  return {
    eyebrow: api.eyebrow,
    title: api.title,
    highlight: api.highlight,
    sub: api.sub,
    promises: api.promises,
    photo: api.photo_url ? { uri: `${base}${api.photo_url}` } : null,
    note: api.note_url ? { uri: `${base}${api.note_url}` } : null,
    features: api.features.map((f) => ({ icon: isIcon(f.icon) ? f.icon : 'grid', tint: isTint(f.tint) ? f.tint : 'blue', title: f.title, detail: f.detail })),
    calculator: { title: c.title, sub: c.sub, studentsLabel: c.students_label, students: c.students, button: c.button, note: c.note },
    plans: api.plans.map((p) => ({ id: p.id, name: p.name, monthly: p.monthly_minor, currency: p.currency, blurb: p.blurb })),
    preview: { title: api.preview.title, sub: api.preview.sub },
    schemes: api.schemes.map((s) => ({ track: s.track, country: s.country, level: s.level, className: s.class, subject: s.subject, topics: s.topics })),
    setup: { title: api.setup.title, sub: api.setup.sub, steps: api.setup.steps, cta: api.setup.cta },
    demo: api.demo && MAPLE_PATH.test(api.demo.href) ? { label: api.demo.label, href: api.demo.href as Href } : null,
  };
}

/** What a school pays a month on a plan: every learner at the plan's price. */
export function monthlyCost(students: number, plan: Pick<SchoolPlan, 'monthly'>): number {
  return students * plan.monthly;
}

/** The number of students typed (commas and spaces allowed), up to MAX_STUDENTS; null for none. */
export function studentsFrom(text: string): number | null {
  const digits = text.replace(/[\s,]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return n > 0 ? Math.min(n, MAX_STUDENTS) : null;
}

export interface TitleLine {
  before: string;
  accent: string;
  after: string;
}

/** Each line of the title, split around its blue words (the first line that holds them). */
export function titleParts(title: string, highlight: string): TitleLine[] {
  let found = false;
  return title.split('\n').map((line) => {
    const at = highlight && !found ? line.indexOf(highlight) : -1;
    if (at < 0) return { before: line, accent: '', after: '' };
    found = true;
    return { before: line.slice(0, at), accent: highlight, after: line.slice(at + highlight.length) };
  });
}
