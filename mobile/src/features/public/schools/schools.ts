/**
 * The For Schools page as the Dec 2026 reference draws it, on what Maple can show: the hero, the
 * feature tiles, a cost calculator priced from the school plans on sale, sample schemes of work from
 * the curriculum, the results worked out from open schools' own records, and the 15-minute setup. Real
 * builds read it from GET /api/v1/site/schools/; the sample build passes mock/schools-page.ts. No
 * customers or returns are claimed, and a result shows only when the API sends it.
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
  /** The heading over each plan's cost, what's asked when the number can't be read, and the words after a price. */
  resultsTitle: string;
  noStudents: string;
  perLearner: string;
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
  /** The level's first and last class, e.g. P1–P7. */
  classes: string;
  className: string;
  subject: string;
  topics: readonly SchemeTopic[];
}

/** One result: rise is average percentage points gained, the rest are percentages. */
export interface ResultFigure {
  key: 'rise' | 'active' | 'passed' | 'attendance';
  value: number;
  label: string;
}

/** The results card: figures from open schools' records, and how many learners and schools are behind them. */
export interface SchoolsResults {
  title: string;
  learners: number;
  schools: number;
  /** Who is behind the figures, in Maple's words with the counts filled in. */
  basis: string;
  figures: readonly ResultFigure[];
}

/** The curriculum preview's words: its heading, the scheme's label and the table's columns. */
export interface SchoolsPreview {
  title: string;
  sub: string;
  schemeLabel: string;
  number: string;
  topic: string;
  objectives: string;
}

/** A curriculum board Maple teaches (with its country) or a school on the School Network (with its town). */
export interface TrustedItem {
  kind: 'curriculum' | 'school';
  name: string;
  detail: string;
}

/** The trusted strip: the curricula Maple teaches, then schools listed on the School Network. */
export interface SchoolsTrusted {
  title: string;
  sub: string;
  viewAll: { label: string; href: Href } | null;
  items: readonly TrustedItem[];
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
  preview: SchoolsPreview;
  schemes: readonly Scheme[];
  setup: { title: string; sub: string; steps: readonly { title: string; detail: string }[]; cta: string };
  /** The Maple page that books a demo, when Maple has one. */
  demo: { label: string; href: Href } | null;
  /** Shown only when the API has worked out at least one figure. */
  results: SchoolsResults | null;
  /** The page's title and description for search engines and link previews. */
  meta: { title: string; description: string };
  /** What the hero photo shows, for screen readers. */
  photoLabel: string;
  /** Shown only when the API lists a curriculum or a school. */
  trusted: SchoolsTrusted | null;
}

const isIcon = (name: string): name is IconName => (ICON_NAMES as readonly string[]).includes(name);
const isTint = (name: string): name is Tint => (TINTS as readonly string[]).includes(name);

/** A Maple page: never a script or another site. */
const MAPLE_PATH = /^\/[a-z0-9][a-z0-9/_-]*$/;

/** A Maple page link, or null when it would leave Maple. */
function mapleLink(link: { label: string; href: string } | null): { label: string; href: Href } | null {
  return link && MAPLE_PATH.test(link.href) ? { label: link.label, href: link.href as Href } : null;
}

function trustedFromApi(t: ApiSchools['trusted']): SchoolsTrusted | null {
  if (!t || t.items.length === 0) return null;
  return { title: t.title, sub: t.sub, viewAll: mapleLink(t.view_all), items: t.items.map((i) => ({ ...i })) };
}

/** The page from the API; pictures are served from base, unknown icons and tints fall back to plain ones. */
export function schoolsFromApi(api: ApiSchools, base: string): SchoolsPage {
  const c = api.calculator;
  const p = api.preview;
  return {
    eyebrow: api.eyebrow,
    title: api.title,
    highlight: api.highlight,
    sub: api.sub,
    promises: api.promises,
    photo: api.photo_url ? { uri: `${base}${api.photo_url}` } : null,
    note: api.note_url ? { uri: `${base}${api.note_url}` } : null,
    features: api.features.map((f) => ({ icon: isIcon(f.icon) ? f.icon : 'grid', tint: isTint(f.tint) ? f.tint : 'blue', title: f.title, detail: f.detail })),
    calculator: {
      title: c.title,
      sub: c.sub,
      studentsLabel: c.students_label,
      students: c.students,
      button: c.button,
      note: c.note,
      resultsTitle: c.results_title,
      noStudents: c.no_students,
      perLearner: c.per_learner,
    },
    plans: api.plans.map((p) => ({ id: p.id, name: p.name, monthly: p.monthly_minor, currency: p.currency, blurb: p.blurb })),
    preview: { title: p.title, sub: p.sub, schemeLabel: p.scheme_label, number: p.number, topic: p.topic, objectives: p.objectives },
    schemes: api.schemes.map((s) => ({ track: s.track, country: s.country, level: s.level, classes: s.classes, className: s.class, subject: s.subject, topics: s.topics })),
    setup: { title: api.setup.title, sub: api.setup.sub, steps: api.setup.steps, cta: api.setup.cta },
    demo: mapleLink(api.demo),
    results: api.results && api.results.figures.length > 0 ? { ...api.results, figures: api.results.figures.map((f) => ({ ...f })) } : null,
    meta: { title: api.meta.title, description: api.meta.description },
    photoLabel: api.photo_label,
    trusted: trustedFromApi(api.trusted),
  };
}

/** A result as the card writes it: a rise in points with its sign, the rest as percentages. */
export function resultText(figure: ResultFigure): string {
  if (figure.key !== 'rise') return `${figure.value}%`;
  if (figure.value > 0) return `+${figure.value} pts`;
  if (figure.value < 0) return `−${-figure.value} pts`;
  return '0 pts';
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
