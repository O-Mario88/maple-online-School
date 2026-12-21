/**
 * School admin › Edit School Prospectus (Edwin's School Connect mockup 18): what the school prepares for its public
 * profile, from GET /api/v1/schools/{school}/prospectus/, drawn as the page shows it. A figure nobody has recorded is
 * said to be missing, never guessed. The design build draws the sample (mock/prospectus-editor.ts).
 */
import { sizeLabel } from '@/features/learner/exams/apply/documentsStep';
import { type Pic, picture } from '@/features/learner/exams/examHome';
import type { ProfileInput } from '@/features/learner/exams/profile/profile';
import type { Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

type Api = components['schemas']['ProspectusEditor'];
type ApiContent = Api['content'];
type Shot = string | number | null;
export type ContentToSend = components['schemas']['ProspectusContentInput'];

export type Project = Omit<ApiContent['projects'][number], 'photo_url'> & { photo_url: Shot };
export type Facility = Omit<ApiContent['facilities'][number], 'photo_url'> & { photo_url: Shot };
export type Resource = ApiContent['resources'][number];

export interface Content extends Omit<ApiContent, 'cover_url' | 'projects' | 'facilities'> {
  cover_url: Shot;
  projects: Project[];
  facilities: Facility[];
}

export interface ProspectusEditorInput extends Omit<Api, 'content'> {
  content: Content;
  /** The profile to preview, in the design build; the real page asks the API. */
  preview?: ProfileInput;
}

interface Status {
  readonly label: string;
  readonly tone: Tone;
  readonly icon: IconName;
}

export interface ResultRow {
  readonly key: string;
  readonly year: string;
  readonly cohort: string;
  readonly candidates: string;
  readonly mean: string;
  readonly transition: string;
  readonly status: Status;
  /** Why Maple sent it back. */
  readonly note: string;
  readonly evidence: { readonly name: string; readonly url: string };
}

export interface ProspectusStat {
  readonly key: 'students' | 'staff' | 'levels' | 'established';
  readonly icon: IconName;
  readonly value: string;
  readonly label: string;
}

export interface Activity {
  readonly label: string;
  readonly icon: IconName;
}

export interface ProspectusPage {
  readonly name: string;
  readonly cover?: Pic;
  readonly stats: readonly ProspectusStat[];
  readonly ready: { readonly good: boolean; readonly label: string };
  readonly notice?: { readonly tone: 'waiting' | 'bad'; readonly title: string; readonly line: string };
  /** Which version the page shows, under the description. */
  readonly version: string;
  readonly results: { readonly line: string; readonly transition: string; readonly rows: readonly ResultRow[] };
  readonly projects: readonly { readonly title: string; readonly meta: string; readonly photo?: Pic; readonly status: Status }[];
  readonly resources: readonly { readonly title: string; readonly meta: string; readonly url: string; readonly fileName: string }[];
  readonly facilities: readonly { readonly title: string; readonly photo?: Pic; readonly status: Status }[];
  readonly sports: readonly Activity[];
  readonly clubs: readonly Activity[];
}

export const ABOUT_MAX = 500;
/** UNEB's O-level bands are the ones a year's grades are given in. */
export const GRADED_EXAM = 'UCE';

const NONE = '–';
const MISSING = 'Not recorded';
const count = (n: number) => n.toLocaleString('en-US');
const day = (at: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Kampala' }).format(new Date(at));

const LEVELS: Readonly<Record<string, { stage: string; from: number; to: number }>> = {
  Primary: { stage: 'Primary', from: 1, to: 7 },
  'O-Level': { stage: 'Senior', from: 1, to: 4 },
  'A-Level': { stage: 'Senior', from: 5, to: 6 },
};

/** "Senior 1 – 6" where the school's examinations are Uganda's; elsewhere the levels by their own names. */
function levelsLabel(levels: readonly string[], ugandan: boolean): string {
  if (!levels.length) return MISSING;
  if (!ugandan || levels.some((l) => !(l in LEVELS))) return levels.join(', ');
  const stages = [...new Set(levels.map((l) => LEVELS[l].stage))];
  return stages
    .map((stage) => {
      const of = levels.map((l) => LEVELS[l]).filter((l) => l.stage === stage);
      return `${stage} ${Math.min(...of.map((l) => l.from))} – ${Math.max(...of.map((l) => l.to))}`;
    })
    .join(', ');
}

/** The class that sits a level's examination, and where its candidates go next. */
const COHORT: Readonly<Record<string, string>> = { Primary: 'Primary 7', 'O-Level': 'Senior 4', 'A-Level': 'Senior 6' };
const NEXT: Readonly<Record<string, string>> = { Primary: 'Secondary Transition', 'O-Level': 'A-Level Transition', 'A-Level': 'University Transition' };

const RESULT_STATUS: Readonly<Record<Api['results'][number]['status'], Status>> = {
  verified: { label: 'Verified', tone: 'green', icon: 'check' },
  waiting: { label: 'Waiting', tone: 'orange', icon: 'clock' },
  returned: { label: 'Sent back', tone: 'red', icon: 'alert' },
};
const SHOWN: Status = { label: 'Published', tone: 'green', icon: 'check' };
const HIDDEN: Status = { label: 'Hidden', tone: 'grey', icon: 'eyeOff' };
const AVAILABLE: Status = { label: 'Available', tone: 'green', icon: 'check' };
const CLOSED: Status = { label: 'Closed', tone: 'grey', icon: 'ban' };

function resultsOf(results: Api['results']): ProspectusPage['results'] {
  const exams = [...new Set(results.map((r) => r.exam))];
  return {
    line: `${exams.length ? exams.join(', ') : 'National Exam'} Results • Upload certificates and verification evidence per cohort.`,
    transition: exams.length > 1 ? 'Went On' : (NEXT[results[0]?.level] ?? 'Went On'),
    rows: results.map((r) => ({
      key: `${r.exam}-${r.year}`,
      year: String(r.year),
      cohort: `${COHORT[r.level] ?? r.exam}${exams.length > 1 && r.level in COHORT ? ` (${r.exam})` : ''}`,
      candidates: r.candidates === null ? NONE : count(r.candidates),
      mean: r.mean_grade || NONE,
      transition: r.transition_pct === null ? NONE : `${r.transition_pct}%`,
      status: RESULT_STATUS[r.status],
      note: r.status === 'returned' ? r.note : '',
      evidence: { name: r.evidence.name || `${r.exam}_${r.year}`, url: r.evidence.url },
    })),
  };
}

const ICONS: readonly (readonly [RegExp, IconName])[] = [
  [/rugby/i, 'rugby'],
  [/ball|tennis|badminton|cricket|hockey/i, 'ball'],
  [/athletic|running|gym|martial|cycling/i, 'medal'],
  [/swim/i, 'swim'],
  [/chess/i, 'knight'],
  [/robot/i, 'robot'],
  [/debate|speaking|\bmun\b/i, 'chat'],
  [/environment|farm|wildlife|green/i, 'leaf'],
  [/music|choir|band/i, 'music'],
  [/\bart\b|design/i, 'palette'],
  [/drama|theatre|dance/i, 'smile'],
  [/liter|book|writ|journal/i, 'book'],
  [/entrepreneur|business/i, 'bulb'],
  [/\bict\b|computer|coding/i, 'screen'],
  [/science/i, 'flask'],
  [/math/i, 'calculator'],
];

export const activityIcon = (name: string): IconName => ICONS.find(([of]) => of.test(name))?.[1] ?? 'star';
const activities = (list: readonly string[]): Activity[] => list.map((label) => ({ label, icon: activityIcon(label) }));

function noticeOf({ submission, changed }: ProspectusEditorInput): ProspectusPage['notice'] {
  if (submission?.status === 'returned') return { tone: 'bad', title: 'Maple sent your prospectus back', line: submission.note || 'Change it and submit it again.' };
  if (submission?.status !== 'submitted') return undefined;
  const next = changed ? 'You have changed it since: submit it again to send Maple the newer version.' : 'Learners see it once Maple has approved it.';
  return { tone: 'waiting', title: 'Maple is reviewing your prospectus', line: `Sent ${day(submission.submitted_at)}. ${next}` };
}

function versionOf({ submission, changed }: ProspectusEditorInput): string {
  if (changed) return 'Draft saved. Learners see it once Maple has approved it.';
  if (submission?.status === 'submitted') return 'This is the version Maple is reviewing.';
  return submission?.status === 'returned' ? 'This is the version Maple sent back.' : 'This is what your public profile shows.';
}

/** The examinations the school's levels sit, or all of them while it has not recorded its levels. */
export function examsOffered({ exams, levels }: ProspectusEditorInput): ProspectusEditorInput['exams'] {
  const sat = exams.filter((e) => levels.includes(e.level));
  return sat.length ? sat : exams;
}

const kindOf = (r: Resource) => (r.content_type === 'application/zip' ? 'ZIP' : 'PDF');

export function adaptProspectus(p: ProspectusEditorInput, apiUrl = ''): ProspectusPage {
  const c = p.content;
  const number = (n: number | null) => (n ? count(n) : MISSING);
  const stats: ProspectusStat[] = [
    { key: 'students', icon: 'people', value: number(c.students), label: 'Total Students' },
    { key: 'staff', icon: 'cap', value: number(c.staff), label: 'Teaching Staff' },
    { key: 'levels', icon: 'layers', value: levelsLabel(p.levels, p.exams.some((e) => e.code === GRADED_EXAM)), label: 'Levels Offered' },
    { key: 'established', icon: 'calendar', value: p.established ? String(p.established) : MISSING, label: 'Year Established' },
  ];
  const lacking = stats.filter((x) => x.value === MISSING).length;
  return {
    name: c.name,
    cover: picture(c.cover_url, apiUrl),
    stats,
    ready: { good: lacking === 0, label: lacking === 0 ? 'Good to go' : `${lacking} to add` },
    notice: noticeOf(p),
    version: versionOf(p),
    results: resultsOf(p.results),
    projects: c.projects.map((x) => ({ title: x.title, meta: [x.area, x.class_label].filter(Boolean).join(' • '), photo: picture(x.photo_url, apiUrl), status: x.published ? SHOWN : HIDDEN })),
    resources: c.resources.map((x) => ({ title: `${x.title} (${kindOf(x)})`, meta: `${sizeLabel(x.size_bytes)} • Updated ${day(x.updated_at)}`, url: x.url, fileName: x.file_name })),
    facilities: c.facilities.map((x) => ({ title: x.title, photo: picture(x.photo_url, apiUrl), status: x.available ? AVAILABLE : CLOSED })),
    sports: activities(c.sports),
    clubs: activities(c.clubs),
  };
}

/** The list with the item at a place changed, or added at the end when there is no place yet. */
export const putAt = <T>(list: readonly T[], at: number | null, item: T): T[] => (at === null ? [...list, item] : list.map((x, i) => (i === at ? item : x)));
export const removeAt = <T>(list: readonly T[], at: number): T[] => list.filter((_, i) => i !== at);

/** The content as the API takes it: what the school decides, without the links and sizes the API gave. */
export function toSend(c: Content): ContentToSend {
  return {
    name: c.name,
    tagline: c.tagline,
    about: c.about,
    cover: c.cover,
    students: c.students,
    staff: c.staff,
    projects: c.projects.map(({ title, area, class_label, photo, published }) => ({ title, area, class_label, photo, published })),
    resources: c.resources.map(({ title, media, file_name }) => ({ title, media, file_name })),
    facilities: c.facilities.map(({ title, photo, available }) => ({ title, photo, available })),
    sports: c.sports,
    clubs: c.clubs,
  };
}

/** A year's results as they are typed. */
export interface ResultForm {
  exam: string;
  year: string;
  candidates: string;
  distinctions: string;
  credits: string;
  passes: string;
  passRate: string;
  mean: string;
  transition: string;
  source: string;
  fileName: string;
}

export interface ResultToSend {
  exam: string;
  year: number;
  candidates?: number;
  distinctions?: number;
  credits?: number;
  passes?: number;
  pass_rate?: number;
  mean_grade: string;
  transition_pct?: number;
  source: string;
  evidence_name: string;
}

const FIRST_YEAR = 1900;
const whole = (v: string): number | null => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : null);
const percent = (v: string): number | null => (/^\d{1,3}(\.\d)?$/.test(v.trim()) && Number(v) <= 100 ? Number(v) : null);

/** The results ready to send, or what to put right first. */
export function resultToSend(f: ResultForm, thisYear: number): ResultToSend | string {
  const year = whole(f.year);
  if (!f.exam) return 'Choose the examination.';
  if (year === null || year < FIRST_YEAR || year > thisYear) return `Give the year of the examination, up to ${thisYear}.`;
  const transition = f.transition.trim() ? percent(f.transition) : undefined;
  if (transition === null) return 'Give the share who went on as a percentage from 0 to 100, such as 94.5.';
  if (!f.source.trim()) return 'Say where the results come from, such as UNEB UCE 2025.';
  if (!f.fileName) return 'Choose the certificate or results sheet that proves them.';
  const rest = { mean_grade: f.mean.trim(), ...(transition === undefined ? {} : { transition_pct: transition }), source: f.source.trim(), evidence_name: f.fileName };
  const candidates = whole(f.candidates);
  if (f.exam !== GRADED_EXAM) {
    const rate = whole(f.passRate);
    if (rate === null || rate > 100) return 'Give the pass rate as a whole percentage from 0 to 100.';
    if (f.candidates.trim() && !candidates) return 'Give the number of candidates, or leave it out.';
    return { exam: f.exam, year, ...(candidates ? { candidates } : {}), pass_rate: rate, ...rest };
  }
  const [distinctions, credits, passes] = [whole(f.distinctions), whole(f.credits), whole(f.passes)];
  if (!candidates || distinctions === null || credits === null || passes === null) return 'Give the candidates, and how many had a distinction, a credit and a pass.';
  if (distinctions + credits + passes > candidates) return 'The grades add up to more than the candidates.';
  return { exam: f.exam, year, candidates, distinctions, credits, passes, ...rest };
}

export type FileUse = 'photo' | 'evidence' | 'resource';

const MB = 1024 * 1024;
const PHOTOS = ['image/jpeg', 'image/png', 'image/webp'];
const ZIPS = ['application/zip', 'application/x-zip-compressed', 'application/x-zip'];
/** What each use takes, as the API's media kinds do. */
export const FILE_RULES: Readonly<Record<FileUse, { types: readonly string[]; maxMB: number; named: string; kind: string }>> = {
  photo: { types: PHOTOS, maxMB: 5, named: 'a JPG, PNG or WebP picture', kind: 'image' },
  evidence: { types: ['application/pdf', ...PHOTOS], maxMB: 5, named: 'a PDF or a picture', kind: 'document' },
  resource: { types: ['application/pdf', ...ZIPS], maxMB: 25, named: 'a PDF or a ZIP', kind: 'resource' },
};

export function fileRefusal(use: FileUse, f: { name: string; type: string; size?: number }): string {
  const rule = FILE_RULES[use];
  if (!rule.types.includes(f.type)) return `${f.name} isn’t ${rule.named}.`;
  if (f.size === 0) return `${f.name} is empty.`;
  return (f.size ?? 1) > rule.maxMB * MB ? `${f.name} is larger than ${rule.maxMB} MB.` : '';
}
