/**
 * Maple's curriculum templates (GET /api/v1/command/curricula/) as the design's Global Curriculum & Living Past-Paper
 * Master Taxonomies draws them: the tiles, the frameworks with their crests, the regions they sit in, and each
 * framework's own subjects, what the subject preview knows about them and its published versions. Also the files the
 * page's buttons save: a framework exported as JSON and a subject's template as CSV. The API's figures already include
 * what Maple brought forward from before its records.
 */
import { gradesIn } from '@/features/command/logic/curricula';
import type { CurriculaDesign, DesignFramework, DesignSubject, DesignVersion, SubjectExtra } from '@/features/command/views/CurriculaViews';
import type { components } from '@/lib/api/schema';
import type { KpiData } from '@/mock/command-center/shared';

export type CurriculaApi = components['schemas']['CurriculaPage'];
type FrameworkApi = CurriculaApi['frameworks'][number];

/** The design's tabs, filters and statuses. */
const TABS = ['Subjects', 'Grade Structure', 'Learning Objectives', 'Assessment Framework', 'Past Papers', 'Resources', 'Schools Using', 'Version History'];
const LEVELS = ['All Levels', 'Primary', 'Secondary'];
const CATEGORIES = ['All Categories', 'STEM', 'Languages', 'Humanities', 'Business', 'Arts', 'Health'];
const STATUSES = ['Status', 'Active', 'Draft'];
/** How many frameworks the first tile names before "...". */
const NAMED_FRAMEWORKS = 5;

const count = (n: number) => n.toLocaleString('en-US');

function tiles(api: CurriculaApi): readonly KpiData[] {
  const live = api.frameworks.filter((f) => f.active).map((f) => f.short);
  const named = live.slice(0, NAMED_FRAMEWORKS).join(', ') + (live.length > NAMED_FRAMEWORKS ? '...' : '');
  const change = api.changes.schools_using;
  return [
    { label: 'Curriculum Frameworks', value: count(api.figures.frameworks), caption: named, icon: 'layers', tone: 'blue' },
    { label: 'Subjects', value: count(api.figures.subjects), caption: 'Across all frameworks', icon: 'book', tone: 'green' },
    { label: 'Grade/Level Nodes', value: count(api.figures.grade_nodes), caption: 'With learning objectives', icon: 'layers', tone: 'purple' },
    { label: 'Past Papers', value: count(api.figures.papers), caption: 'Digitized & tagged', icon: 'doc', tone: 'orange' },
    { label: 'Schools Using Templates', value: count(api.figures.schools_using), delta: `${Math.abs(change)}% from last term`, ...(change < 0 ? { down: true } : {}), icon: 'people', tone: 'red' },
  ];
}

function frameworkOf(f: FrameworkApi, base: string): DesignFramework {
  return {
    id: f.code,
    short: f.short,
    name: f.name,
    board: f.board,
    crest: f.crest ? `${base}${f.crest}` : null,
    subjects: f.subjects,
    grades: f.grades,
    gradeRange: f.grade_range,
    schools: f.schools,
    teachers: f.teachers,
    papers: f.papers,
    paperYears: f.paper_years,
    region: f.region,
    description: f.description,
    version: f.version,
    clones: f.clones,
    active: f.active,
  };
}

/** A published day as the design writes it: "Feb 2, 2026". */
function dayOf(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function ownOf(f: FrameworkApi) {
  const subjects: DesignSubject[] = f.subject_list.map((s) => ({ id: s.id, name: s.name, category: s.category, levels: s.levels, resources: s.resources, papers: s.papers, active: true }));
  const preview: Record<string, SubjectExtra> = {};
  for (const s of f.subject_list) {
    if (s.about) preview[s.name] = { about: s.about, topics: s.topics, schools: s.schools, teachers: s.teachers };
  }
  const versions: DesignVersion[] = f.versions.map((v) => ({ v: `v${v.version}`, date: dayOf(v.published_on), by: v.published_by, note: v.note }));
  return { subjects, preview, versions };
}

/** The page as the design draws it; `base` is the API's address, which the crests' addresses are relative to. */
export function curriculaDesign(api: CurriculaApi, base: string): CurriculaDesign {
  const frameworks = api.frameworks.map((f) => frameworkOf(f, base));
  return {
    stats: tiles(api),
    frameworks,
    regions: ['All Regions', ...new Set(frameworks.map((f) => f.region))],
    statuses: STATUSES,
    unebSubjects: [],
    tabs: TABS,
    levels: LEVELS,
    categories: CATEGORIES,
    preview: {},
    versions: [],
    byFramework: Object.fromEntries(api.frameworks.map((f) => [f.code, ownOf(f)])),
  };
}

/** A framework's template as JSON: what a school's copy starts from. */
export function frameworkJson(f: DesignFramework, subjects: readonly DesignSubject[], versions: readonly DesignVersion[]): string {
  const out = {
    framework: f.name,
    short: f.short,
    board: f.board,
    region: f.region,
    grades: f.gradeRange,
    version: f.version,
    description: f.description,
    subjects: subjects.map((s) => ({ name: s.name, category: s.category, levels: s.levels })),
    versions: versions.map((v) => ({ version: v.v, date: v.date, by: v.by, note: v.note })),
  };
  return JSON.stringify(out, null, 2);
}

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** A subject's template as CSV: a row for each grade it covers and each topic Maple holds for it. */
export function subjectTemplateCsv(f: DesignFramework, s: DesignSubject, extra: SubjectExtra | undefined): string {
  const topics = extra?.topics.length ? extra.topics : [''];
  const rows = gradesIn(s.levels).flatMap((g) => topics.map((t) => [f.short, s.name, s.category, g, t].map(cell).join(',')));
  return ['Framework,Subject,Category,Grade,Topic', ...rows].join('\n');
}

export function templateFileName(f: DesignFramework, s: DesignSubject): string {
  return `${f.short}-${s.name.replace(/\s+/g, '-')}-template.csv`;
}
