/**
 * School admin › Academic Structure (Edwin's design of 23 Dec 2026): the page's figures, worked out from what the Go
 * API answers (`/api/v1/schools/{school}/academic-structure/`). The design build feeds the same functions its sample.
 */
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import type { YearMove, YearMoveInput } from './year-move';

export type Structure = components['schemas']['AcademicStructure'];
export type StructureSubject = Structure['subjects'][number];
export type StructureStream = Structure['streams'][number];
export type StructureScale = Structure['scales'][number];
export type StructureFramework = Structure['frameworks'][number];
export type StructureTerm = Structure['terms'][number];
export type Standing = 'verified' | 'adapted' | 'awaiting';
export type LevelChoice = number | 'all';

export type TabKey = 'overview' | 'calendar' | 'streams' | 'matrix' | 'scales' | 'competencies';
export const TABS: readonly { key: TabKey; label: string; title: string }[] = [
  { key: 'overview', label: 'Overview', title: 'Academic Structure Overview' },
  { key: 'calendar', label: 'Campuses & Years', title: 'Campuses & Academic Calendar' },
  { key: 'streams', label: 'Grade Streams', title: 'Grade Streams' },
  { key: 'matrix', label: 'Subject Matrix', title: 'Subjects & Grade Stream Matrix' },
  { key: 'scales', label: 'Grading Scales', title: 'Grading Scales' },
  { key: 'competencies', label: 'Competencies', title: 'Competency Frameworks' },
];

export type TileKey = 'campuses' | 'years' | 'terms' | 'streams' | 'subjects' | 'scales' | 'frameworks';
export interface Tile {
  key: TileKey;
  tab: TabKey;
  icon: IconName;
  label: string;
  count: number;
  caption: string;
}

/** How many subjects show on a page of the matrix, as the design draws it. */
export const MATRIX_PAGE_SIZE = 7;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;
const PUBLISHERS: Readonly<Record<string, string>> = { UG: 'NCDC', KE: 'KICD' };
const ENHANCED: Readonly<Record<string, string>> = { UG: 'CBC Enhanced', KE: 'CBE Enhanced' };
const STANDING_RANK: Readonly<Record<Standing, number>> = { awaiting: 0, adapted: 1, verified: 2 };
export const DEPARTMENTS: readonly { key: components['schemas']['AcademicDepartment']; label: string }[] = [
  { key: 'sciences', label: 'Sciences' },
  { key: 'languages', label: 'Languages' },
  { key: 'humanities', label: 'Humanities' },
  { key: 'technology', label: 'Technology' },
  { key: 'applied', label: 'Applied' },
];

/** A date of the API's ("2026-10-24") at the start of its day, where the reader is. */
function day(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** "Oct 24 – Jan 22". */
export function shortDates(start: string, end: string): string {
  const one = (iso: string) => `${MONTHS[day(iso).getMonth()]} ${day(iso).getDate()}`;
  return `${one(start)} – ${one(end)}`;
}

/** "24 Oct 2026". */
export function longDate(iso: string): string {
  const d = day(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** How far through a term the school is, 0 to 100, counted in whole days as the API counts it. */
export function termProgress(start: string, end: string, today: Date): number {
  const first = day(start).getTime();
  const total = day(end).getTime() - first;
  if (total <= 0) return 0;
  const now = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const done = Math.round((now - first) / DAY_MS) / Math.round(total / DAY_MS);
  return Math.round(Math.min(Math.max(done, 0), 1) * 100);
}

/** A term's name without its year ("Term 3 2026" in 2026 is "Term 3"). */
export function shortTerm(name: string, year: string): string {
  return year && name.endsWith(` ${year}`) ? name.slice(0, -year.length - 1) : name;
}

export function shownYear(s: Structure): Structure['years'][number] | undefined {
  return s.years.find((y) => y.id === s.year);
}

function isOffered(status: string): boolean {
  return status === 'core' || status === 'elective';
}

/** The subjects the school teaches in some class. */
export function offeredSubjects(s: Structure): StructureSubject[] {
  return s.subjects.filter((sub) => sub.cells.some((c) => isOffered(c.status)));
}

/** The subjects a stream can be given a class for: those its class takes that have none for it yet. */
export function subjectsFor(s: Structure, stream: number): StructureSubject[] {
  const level = s.streams.find((x) => x.id === stream)?.class_level_id;
  const given = new Set(s.subject_classes.filter((c) => c.stream_id === stream).map((c) => c.subject_id));
  return s.subjects.filter((sub) => !given.has(sub.id) && sub.cells.some((c) => c.class_level_id === level && isOffered(c.status)));
}

/** "Core in S1. The approved Uganda CBC syllabus is attached.", or what stands behind the subject instead. */
export function subjectNote(s: Structure, stream: Structure['streams'][number], sub: StructureSubject): string {
  const core = sub.cells.some((c) => c.class_level_id === stream.class_level_id && c.status === 'core');
  const standing = sub.verification[String(stream.level_id)];
  const syllabus = standing === 'verified' ? `The approved ${s.school.authority} syllabus is attached.` : standing === 'adapted' ? 'Maple’s own topics are attached.' : 'Its syllabus isn’t on Maple yet.';
  return `${core ? 'Core' : 'Elective'} in ${stream.class_level}. ${syllabus}`;
}

function campusCaption(s: Structure): string {
  const active = s.campuses.filter((c) => c.is_active);
  if (active.length === 0) return 'None active';
  const names = active.map((c) => c.name.replace(/ Campus$/, ''));
  return `${names.length <= 2 ? names.join(' & ') : `${names[0]} + ${names.length - 1} more`} · Active`;
}

function streamCaption(s: Structure): string {
  const order = s.levels.flatMap((l) => l.classes.map((c) => c.id));
  const taught = [...new Set(s.streams.map((x) => x.class_level_id))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const name = (id: number | undefined) => s.streams.find((x) => x.class_level_id === id)?.class_level ?? '';
  if (taught.length === 0) return 'No streams yet';
  return `${taught.length === 1 ? name(taught[0]) : `${name(taught[0])}–${name(taught[taught.length - 1])}`} Streams`;
}

/** The seven tiles over the page, each with its count and the tab it opens. */
export function tiles(s: Structure): Tile[] {
  const current = s.years.find((y) => y.status === 'current');
  const running = s.terms.find((t) => t.status === 'active');
  const frameworks = orderedFrameworks(s);
  return [
    { key: 'campuses', tab: 'calendar', icon: 'building', label: 'Campuses', count: s.campuses.length, caption: campusCaption(s) },
    { key: 'years', tab: 'calendar', icon: 'calendar', label: 'Academic Years', count: s.years.length, caption: current ? `${current.name} Active` : 'No current year' },
    { key: 'terms', tab: 'calendar', icon: 'calendar', label: 'Terms / Semesters', count: s.terms.length, caption: running ? `${shortTerm(running.name, shownYear(s)?.name ?? '')} Running` : 'None running' },
    { key: 'streams', tab: 'streams', icon: 'layers', label: 'Grade Streams', count: s.streams.length, caption: streamCaption(s) },
    { key: 'subjects', tab: 'matrix', icon: 'book', label: 'Subjects Matrix', count: offeredSubjects(s).length, caption: `${s.school.authority} Mapped` },
    { key: 'scales', tab: 'scales', icon: 'percent', label: 'Grading Scales', count: s.scales.length, caption: s.scales.length ? [...new Set(s.scales.map((x) => x.level).filter(Boolean))].join(', ') : 'None yet' },
    { key: 'frameworks', tab: 'competencies', icon: 'target', label: 'Competency Framework', count: frameworks.length, caption: frameworks.length === 0 ? 'None yet' : frameworks.length === 1 ? frameworks[0].name : `${frameworks[0].name} + ${frameworks.length - 1} more` },
  ];
}

/** The level the matrix opens on: the one most of the school's learners are in, or every level when it has none. */
export function startLevel(s: Structure): LevelChoice {
  const learners = (level: number) => s.streams.filter((x) => x.level_id === level).reduce((sum, x) => sum + x.enrolled, 0);
  const [first] = [...s.levels].sort((a, b) => learners(b.id) - learners(a.id));
  return first ? first.id : 'all';
}

/** Where a subject's material stands against the curriculum publisher's syllabus, in the page's words. */
export function verificationLabel(standing: Standing, country: string): string {
  if (standing === 'verified') return `${PUBLISHERS[country] ?? 'Syllabus'} Verified`;
  if (standing === 'adapted') return ENHANCED[country] ?? 'Maple Enhanced';
  return 'Awaiting syllabus';
}

export type CellStatus = 'core' | 'elective' | 'none' | 'arranged' | 'absent' | 'mixed';
export interface MatrixCell {
  /** The class's id, or the level's when every level is shown. */
  id: number;
  name: string;
  status: CellStatus;
  locked: boolean;
}
export interface MatrixRow {
  id: number;
  name: string;
  code: string;
  title: string;
  department: string;
  cells: MatrixCell[];
  periods: string;
  standing: { key: Standing; label: string };
}
export interface Matrix {
  columns: { id: number; name: string }[];
  rows: MatrixRow[];
  total: number;
  page: number;
  pages: number;
  footer: string;
  /** Subjects of these classes' curriculum the school doesn't offer in any of them yet. */
  unmapped: StructureSubject[];
  /** Subjects the curriculum lets a school arrange for a learner who needs it. No class takes one, so none is a row. */
  arranged: StructureSubject[];
}

function sumUp(cells: StructureSubject['cells']): CellStatus {
  if (cells.length === 0) return 'absent';
  const offered = [...new Set(cells.map((c) => c.status).filter(isOffered))];
  if (offered.length === 0) return cells.some((c) => c.status === 'arranged') ? 'arranged' : 'none';
  return offered.length === 1 ? (offered[0] as CellStatus) : 'mixed';
}

function periodsOf(cells: StructureSubject['cells']): string {
  const values = [...new Set(cells.filter((c) => isOffered(c.status) && c.periods > 0).map((c) => c.periods))].sort((a, b) => a - b);
  if (values.length === 0) return '—';
  return values.length === 1 ? String(values[0]) : `${values[0]}–${values[values.length - 1]}`;
}

function standingOf(sub: StructureSubject, levels: readonly number[]): Standing {
  const found = levels.map((l) => (sub.verification[String(l)] ?? 'awaiting') as Standing);
  return found.reduce<Standing>((low, x) => (STANDING_RANK[x] < STANDING_RANK[low] ? x : low), found[0] ?? 'awaiting');
}

/** The subject matrix for one level (a column per class) or every level (a column per level), searched and paged. */
export function matrix(s: Structure, choice: { level: LevelChoice; query: string; page: number }): Matrix {
  const level = choice.level === 'all' ? undefined : s.levels.find((l) => l.id === choice.level);
  const classIds = new Set((level ? [level] : s.levels).flatMap((l) => l.classes.map((c) => c.id)));
  const columns = level ? level.classes.map((c) => ({ id: c.id, name: c.name })) : s.levels.map((l) => ({ id: l.id, name: l.label }));
  const inView = (sub: StructureSubject) => sub.cells.filter((c) => classIds.has(c.class_level_id));
  const wanted = choice.query.trim().toLowerCase();
  const all = s.subjects.filter((sub) => inView(sub).some((c) => isOffered(c.status)));
  const matching = wanted ? all.filter((sub) => `${sub.name} ${sub.curriculum_name} ${sub.code}`.toLowerCase().includes(wanted)) : all;
  const pages = Math.max(1, Math.ceil(matching.length / MATRIX_PAGE_SIZE));
  const page = Math.min(Math.max(choice.page, 1), pages);
  const rows = matching.slice((page - 1) * MATRIX_PAGE_SIZE, page * MATRIX_PAGE_SIZE).map((sub): MatrixRow => {
    const cells = inView(sub);
    const taught = [...new Set(cells.filter((c) => isOffered(c.status)).map((c) => c.level_id))];
    const key = standingOf(sub, level ? [level.id] : taught);
    return {
      id: sub.id,
      name: sub.name,
      code: sub.code,
      title: sub.code ? `${sub.name} (${sub.code})` : sub.name,
      department: DEPARTMENTS.find((d) => d.key === sub.department)?.label ?? '—',
      cells: level
        ? level.classes.map((c): MatrixCell => {
            const cell = cells.find((x) => x.class_level_id === c.id);
            return { id: c.id, name: c.name, status: (cell?.status ?? 'absent') as CellStatus, locked: cell?.locked ?? true };
          })
        : s.levels.map((l): MatrixCell => ({ id: l.id, name: l.label, status: sumUp(cells.filter((c) => c.level_id === l.id)), locked: true })),
      periods: periodsOf(cells),
      standing: { key, label: verificationLabel(key, s.school.country) },
    };
  });
  const curriculum = level ? `${s.school.authority} ${level.name}` : s.school.authority;
  return {
    columns,
    rows,
    total: matching.length,
    page,
    pages,
    footer: matching.length === 0 ? 'No subjects match' : `Showing ${rows.length} of ${matching.length} subjects · 100% mapped to the ${curriculum} curriculum`,
    unmapped: s.subjects.filter((sub) => inView(sub).length > 0 && inView(sub).every((c) => c.status === 'none')),
    arranged: s.subjects.filter((sub) => inView(sub).some((c) => c.status === 'arranged') && !inView(sub).some((c) => isOffered(c.status))),
  };
}

export interface CalendarPanel {
  title: string;
  segments: { label: string; state: 'completed' | 'upcoming' }[];
  running: { label: string; progress: number } | null;
}

/** The year's terms as the calendar card draws them: finished and coming terms as bars, the running one with its progress. */
export function calendarPanel(s: Structure, today: Date): CalendarPanel {
  const year = shownYear(s)?.name ?? '';
  const active = s.terms.find((t) => t.status === 'active');
  const progress = active ? termProgress(active.start_date, active.end_date, today) : 0;
  return {
    title: year ? `Academic Year ${year}` : 'No academic year yet',
    segments: s.terms
      .filter((t) => t.status !== 'active')
      .map((t) => ({ label: `${shortTerm(t.name, year)} (${t.status === 'completed' ? 'Completed' : 'Upcoming'})`, state: t.status === 'completed' ? ('completed' as const) : ('upcoming' as const) })),
    running: active ? { label: `${shortTerm(active.name, year)} (Active · ${shortDates(active.start_date, active.end_date)} · ${progress}%)`, progress: progress / 100 } : null,
  };
}

/** The three fullest streams that have seats set, fullest first. */
export function capacityBars(s: Structure): { label: string; value: number }[] {
  return s.streams
    .filter((x) => x.is_active && x.capacity && x.capacity > 0)
    .map((x) => ({ label: `${x.name} (${x.enrolled}/${x.capacity})`, value: Math.min(x.enrolled / (x.capacity ?? 1), 1), enrolled: x.enrolled }))
    .sort((a, b) => b.value - a.value || b.enrolled - a.enrolled || a.label.localeCompare(b.label))
    .slice(0, 3)
    .map(({ label, value }) => ({ label, value }));
}

const SOURCE_RANK: Readonly<Record<string, number>> = { ncdc: 0, maple: 1, school: 2 };

/** Frameworks with the curriculum publisher's first, then Maple's, then the school's own. */
export function orderedFrameworks(s: Structure): StructureFramework[] {
  return [...s.frameworks].sort((a, b) => (SOURCE_RANK[a.source] ?? 3) - (SOURCE_RANK[b.source] ?? 3) || a.name.localeCompare(b.name));
}

/** Whose a framework is, in the page's words: Maple's own is never called the publisher's. */
export function sourceLabel(source: string, country: string): string {
  if (source === 'ncdc') return `${PUBLISHERS[country] ?? 'Curriculum'} score grid`;
  return source === 'maple' ? 'Maple’s adaptation' : 'School’s own';
}

export interface GradingPanel {
  scale: string;
  bands: { label: string; line: string }[];
  rubric: { name: string; areas: string } | null;
  passNote: string;
}

/** The scale in use for a level and its rubric; with every level shown, the first level that has one. */
export function gradingPanel(s: Structure, choice: LevelChoice): GradingPanel {
  const inUse = s.scales.filter((x) => x.is_active);
  const scale = choice === 'all' ? s.levels.map((l) => inUse.find((x) => x.level_id === l.id)).find(Boolean) : inUse.find((x) => x.level_id === choice);
  const rubric = orderedFrameworks(s).find((f) => f.is_active && (scale ? f.level_id === scale.level_id : choice === 'all' || f.level_id === choice));
  return {
    scale: scale?.name ?? 'No grading scale in use',
    bands: (scale?.bands ?? []).map((b) => ({ label: b.label, line: `(${b.min}–${b.max}%) · ${b.descriptor}` })),
    rubric: rubric ? { name: `${rubric.name} Active`, areas: rubric.areas.map((a) => a.name).join(' · ') } : null,
    passNote: scale ? `Pass mark ${scale.pass_mark}% · Maple mastery ${s.mastery_threshold}%` : '',
  };
}

export const SCHOOL_TYPES: readonly { key: Structure['campuses'][number]['school_type']; label: string }[] = [
  { key: 'primary', label: 'Primary' },
  { key: 'secondary', label: 'Secondary' },
  { key: 'combined', label: 'Combined' },
];
export const BOARDING: readonly { key: Structure['campuses'][number]['boarding']; label: string }[] = [
  { key: 'day', label: 'Day' },
  { key: 'boarding', label: 'Boarding' },
  { key: 'day_boarding', label: 'Day & Boarding' },
];
export const SCALE_KINDS: readonly { key: components['schemas']['AcademicScaleKind']; label: string }[] = [
  { key: 'percentage', label: 'Numeric %' },
  { key: 'divisions', label: 'Divisions' },
  { key: 'letters', label: 'Letter grades' },
  { key: 'descriptors', label: 'CBC descriptors' },
];
export const FRAMEWORK_USES: readonly { key: components['schemas']['AcademicFrameworkUse']; label: string }[] = [
  { key: 'activity_of_integration', label: 'Activities of Integration' },
  { key: 'practical', label: 'Practicals' },
  { key: 'project', label: 'Project Work' },
  { key: 'exercise', label: 'Exercises' },
];

/** A stored choice's words on the page. */
export function labelOf<K extends string>(list: readonly { key: K; label: string }[], key: string): string {
  return list.find((x) => x.key === key)?.label ?? key;
}

export interface OverviewRow {
  id: number;
  level: string;
  classes: string;
  streams: number;
  learners: number;
  seats: string;
  subjects: number;
  scale: string;
  rubric: string;
}

/** Each level the school teaches, summed up: its classes, streams, learners and seats, subjects, scale and rubric. */
export function overview(s: Structure): OverviewRow[] {
  const frameworks = orderedFrameworks(s);
  return s.levels.map((l) => {
    const streams = s.streams.filter((x) => x.level_id === l.id && x.is_active);
    const seats = streams.reduce((sum, x) => sum + (x.capacity ?? 0), 0);
    const learners = streams.reduce((sum, x) => sum + x.enrolled, 0);
    const classes = new Set(l.classes.map((c) => c.id));
    return {
      id: l.id,
      level: l.label,
      classes: l.range,
      streams: streams.length,
      learners,
      seats: seats > 0 ? `${learners}/${seats}` : '—',
      subjects: s.subjects.filter((sub) => sub.cells.some((c) => classes.has(c.class_level_id) && isOffered(c.status))).length,
      scale: s.scales.find((x) => x.is_active && x.level_id === l.id)?.name ?? 'None in use',
      rubric: frameworks.find((f) => f.is_active && f.level_id === l.id)?.name ?? 'None in use',
    };
  });
}

/** The things the page adds and changes besides a subject's place in the matrix. */
export type Unit = 'campus' | 'year' | 'term' | 'stream' | 'scale' | 'framework';
export const UNITS: readonly { key: Unit; label: string; icon: IconName; body: string }[] = [
  { key: 'campus', label: 'Campus', icon: 'building', body: 'A site of the school, with its district and type.' },
  { key: 'year', label: 'Academic Year', icon: 'calendar', body: 'A year’s first and last day. One year is current.' },
  { key: 'term', label: 'Term', icon: 'calendar', body: 'A term or semester of the year shown, with its holiday breaks.' },
  { key: 'stream', label: 'Grade Stream', icon: 'layers', body: 'A class group such as S3 East, with its teacher and seats.' },
  { key: 'scale', label: 'Grading Scale', icon: 'percent', body: 'Score bands and a pass mark for a level’s report cards.' },
  { key: 'framework', label: 'Competency Framework', icon: 'target', body: 'A rubric of the school’s own for marking tasks.' },
];

export interface Writes {
  campus: components['schemas']['AcademicCampusInput'];
  year: components['schemas']['AcademicYearInput'];
  term: components['schemas']['AcademicTermInput'];
  stream: components['schemas']['AcademicStreamInput'];
  subjectClass: components['schemas']['AcademicSubjectClassInput'];
  scale: components['schemas']['AcademicScaleInput'];
  framework: components['schemas']['AcademicFrameworkInput'];
  subject: components['schemas']['AcademicSubjectInput'];
}

/** What the page asks for: the API answers in real builds and the sample answers in the design build. */
/** What one import from Maple's template added. */
export interface Imported {
  scales: number;
  frameworks: number;
}

const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What to tell the person after an import: what it added, or that no level lacked anything. */
export function importedLine(n: Imported): string {
  const parts = [n.scales ? counted(n.scales, 'grading scale') : '', n.frameworks ? counted(n.frameworks, 'competency rubric') : ''].filter(Boolean);
  return parts.length ? `Added ${parts.join(' and ')} from Maple’s template.` : 'Every level already has a grading scale and a rubric. Nothing was added.';
}

export const TEMPLATE_ROW = { label: 'Import from Template', body: 'Give each level without a grading scale or a rubric Maple’s starting one. Your own are left alone.' } as const;

export type TermClosing = components['schemas']['TermClosing'];

/** What stands before a term is closed, a line each, with whether it is finished. */
export function closingRows(c: TermClosing): { label: string; value: string; done: boolean }[] {
  const all = (t: { done: number; of: number }) => t.of > 0 && t.done >= t.of;
  return [
    { label: 'Report cards published', value: c.cards.of ? `${c.cards.done} of ${c.cards.of}` : 'No marks entered', done: all(c.cards) },
    { label: 'Marks approved', value: c.not_approved.length ? `Not ${c.not_approved.join(', ')}` : c.cards.of ? 'All subjects' : 'No marks entered', done: c.cards.of > 0 && c.not_approved.length === 0 },
    { label: 'Work handed in and not marked', value: c.unmarked ? String(c.unmarked) : 'None', done: c.unmarked === 0 },
    { label: 'Registers taken', value: `${c.registers.done} of ${counted(c.registers.of, 'day')}`, done: all(c.registers) },
  ];
}

/** What closing the term does, and what follows it. */
export function afterClosing(c: TermClosing): string {
  const next = c.next ? `${c.next.name} starts on ${longDate(c.next.start_date)}.` : 'The school has no term after it yet: add the next one, and it becomes the current term.';
  return `Once closed, the term’s marks, registers and remarks can’t be changed, and it can’t be opened again. A published card can still be corrected with a reason, and a mark that a learner’s promotion waits on can still be added. ${next}`;
}

export function unmarkedNote(n: number): string {
  if (n === 0) return '';
  if (n === 1) return '1 piece of work is not marked yet. Its teacher can still mark it, but the mark won’t be on this term’s cards.';
  return `${n} pieces of work are not marked yet. Their teachers can still mark them, but the marks won’t be on this term’s cards.`;
}

export interface StructureLive {
  chooseYear: (id: number) => void;
  /** What stands before the term is closed, or why it could not be read. */
  closing: (term: number) => Promise<TermClosing | string>;
  /** Closes the term; answers why it was refused, or null once it is closed. */
  closeTerm: (term: number) => Promise<string | null>;
  /** The learners still to move up from a year that is over; null while there is none, or none was read. */
  yearMove: YearMove | null;
  /** Moves a class's learners as the school chose; answers why it was refused, or null once they have moved. */
  moveUp: (body: YearMoveInput) => Promise<string | null>;
  /** Adds (id 0) or changes one; answers why it was refused, or null once it is saved. */
  save: <K extends keyof Writes>(kind: K, id: number, body: Writes[K]) => Promise<string | null>;
  /** Saves the structure as a sheet that names no learner. */
  exportSheet: () => void;
  exporting: boolean;
  /** Fills each level that lacks a scale in use or a rubric from Maple's template, and answers what to tell the person. */
  importTemplate: () => Promise<string>;
  /** The learners of a grade stream by name, for the leaders who may read its class list. It rejects with why not. */
  roster: (stream: number) => Promise<readonly string[]>;
  /** Opens a grade stream's curriculum delivery. The page supplies it where the person may read delivery. */
  inspectDelivery?: (stream: number) => void;
  /**
   * How to open the arrangements of a subject the curriculum lets a school arrange for a learner who needs it, by the
   * curriculum's name for it; nothing for any other subject, or for a person who may not arrange.
   */
  arrange?: (curriculumName: string) => (() => void) | undefined;
}
