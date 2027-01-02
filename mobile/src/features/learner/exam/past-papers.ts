/**
 * The past papers list (/learn/past-papers): the practice papers the API serves
 * (GET /api/v1/learner/practice-papers/) as the design's rows, with the design's exam chips, search,
 * Subject / Year / Paper / Board filters and the learner's saved papers. A paper's marks are its full marks as the
 * exam sets them, or one a question where Maple has none. Downloads wait for Premium's offline learning.
 */
import type { components } from '@/lib/api/schema';
import { paperKind } from '@/lib/curriculum/alignment';
import type { IconName } from '@/lib/icons';

type SchoolPaper = components['schemas']['SchoolPaper'];
type Recorded = components['schemas']['PracticeRecorded'];
type ApiSummary = components['schemas']['PracticePaperList']['papers'][number];

export interface PastPaperRow {
  id: string;
  exam: string;
  subject: string;
  year: number;
  paper: string;
  minutes: number;
  marks: number;
  /** Whose paper it is: an examining body only for a paper it really set, Maple for Maple's own practice. */
  board: string;
  /** Whether the learner saved it. */
  saved: boolean;
  /** What kind of paper its sitting is, once the curriculum review labelled it ("Official UNEB"); null before. */
  kind: string | null;
  /** The number of a paper the learner's teacher uploaded: it is read, not answered against the clock. */
  uploaded?: number;
}

/** What the learner has narrowed the list to; null is All. */
export interface PaperFilters {
  exam: string;
  query: string;
  subject: string | null;
  year: number | null;
  paper: string | null;
  board: string | null;
  /** Only the papers the learner saved. */
  saved: boolean;
}

export const ALL_FILTERS: PaperFilters = { exam: 'All', query: '', subject: null, year: null, paper: null, board: null, saved: false };

/** The exams in the design's order; any other exam follows. */
const EXAM_ORDER = ['UCE', 'UACE', 'PLE'];
const EXAM_LABELS: Readonly<Record<string, string>> = { PLE: 'Primary (PLE)' };
const MINUTES_PER_HOUR = 60;
/** Papers shorter than an hour and a half read better in minutes ("89 min", not "1 h 29 min"). */
const MINUTES_SHOWN_BELOW = 90;

/** The examining body from a board in the address ("uneb-uce" is UNEB's UCE). */
export function boardOf(slug: string): string {
  return slug.split('-')[0].toUpperCase();
}

/** Papers Maple wrote for practice, however closely they follow a board's paper. */
const MAPLE_LABELS: readonly string[] = ['sample', 'maple_practice', 'topic_practice'];
export const MAPLE_BOARD = 'Maple';
export const MAPLE_KIND = 'Maple practice';

/** Maple's own work is never shown as an examining body's paper (Edwin, 17 Dec 2026). */
function ownership(p: ApiSummary): Pick<PastPaperRow, 'board' | 'kind'> {
  if (MAPLE_LABELS.includes(p.label) || p.permitted_use === 'maple_original') return { board: MAPLE_BOARD, kind: MAPLE_KIND };
  return { board: boardOf(p.board), kind: paperKind(p.label) };
}

export function pastPaperRows(papers: readonly ApiSummary[]): PastPaperRow[] {
  return papers.map((p) => ({
    id: String(p.id),
    exam: p.exam,
    subject: p.subject_name,
    year: p.year,
    paper: paperName(p.paper),
    minutes: p.minutes,
    marks: p.marks,
    ...ownership(p),
    saved: p.saved,
  }));
}

/** The papers the learner's teachers uploaded, under names of their own so they never pass for one of Maple's. */
export function uploadedRows(papers: readonly SchoolPaper[]): PastPaperRow[] {
  return papers.map((p) => ({
    id: `uploaded-${p.id}`,
    exam: p.exam,
    subject: p.subject_name,
    year: p.year,
    paper: paperName(p.paper),
    minutes: p.minutes,
    marks: p.marks,
    board: p.board,
    saved: p.saved,
    kind: p.teacher ? `From ${p.teacher}` : 'From your teacher',
    uploaded: p.id,
  }));
}

/** Both kinds together: those uploaded for the learner's own class, then Maple's as the API orders them. */
export function allRows(papers: readonly ApiSummary[], uploaded: readonly SchoolPaper[]): PastPaperRow[] {
  return [...uploadedRows(uploaded), ...pastPaperRows(papers)];
}

/** What the row's button does. */
export const startLabel = (r: PastPaperRow): string => (r.uploaded === undefined ? 'Start Practice' : 'Open Paper');

/** A subject's own icon, as the design gives Mathematics a calculator; a document for the rest. */
const SUBJECT_ICONS: readonly [RegExp, IconName][] = [
  [/math/i, 'calculator'],
  [/physics/i, 'atom'],
  [/chemistry|science/i, 'flask'],
  [/biology|agriculture/i, 'leaf'],
  [/english|literature|language/i, 'book'],
  [/geography/i, 'globe'],
];

export function subjectIcon(subject: string): IconName {
  return SUBJECT_ICONS.find(([re]) => re.test(subject))?.[1] ?? 'doc';
}

const NUMBERED_PAPER = /^paper\s*(\d+)$/i;

/** A teacher types a paper's name, so "paper 1" and "PAPER 1" are the one Paper 1; any other name is left as typed. */
export function paperName(typed: string): string {
  const name = typed.trim();
  const m = NUMBERED_PAPER.exec(name);
  return m ? `Paper ${m[1]}` : name;
}

/** "Paper 1" as the design shortens it, "P1"; anything else as it is. */
export function shortPaper(paper: string): string {
  const m = NUMBERED_PAPER.exec(paper.trim());
  return m ? `P${m[1]}` : paper;
}

/** The paper's title as Recent Practice shows it ("UCE Mathematics 2023 – P1"), else the title the attempt was kept under. */
export function attemptTitle(a: { paper_id: number; title: string }, rows: readonly PastPaperRow[]): string {
  const row = rows.find((r) => r.id === String(a.paper_id));
  return row ? `${row.exam} ${row.subject} ${row.year} – ${shortPaper(row.paper)}` : a.title;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HALF_DAY = 12;

/** When an attempt was made, in the learner's own time, as the design writes it: "24 Mar, 10:24 AM". */
export function attemptWhen(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const hour = d.getHours() % HALF_DAY || HALF_DAY;
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${hour}:${minutes} ${d.getHours() < HALF_DAY ? 'AM' : 'PM'}`;
}

/** "Withdrawn by Maple on 29 Dec. Your answers are kept.", without the day where it isn't known. */
export function withdrawnWords(a: Pick<Recorded, 'withdrawn_at'>): string {
  const [day] = attemptWhen(a.withdrawn_at ?? '').split(',');
  return `Withdrawn by Maple${day ? ` on ${day}` : ''}. Your answers are kept.`;
}

/** Where an attempt stands, under its paper's name: finished with its marks, in progress, or on a paper since withdrawn. */
export function attemptState(a: Recorded): string {
  if (a.withdrawn) return withdrawnWords(a);
  const when = attemptWhen(a.at);
  if (!a.completed) return ['In progress', when].filter(Boolean).join(' · ');
  const marks = a.to_mark ? 'your teacher is marking it' : a.score === null ? '' : `${a.score} of ${a.out_of}${a.written > 0 ? ' multiple choice' : ''}`;
  return [`Finished ${when}`.trim(), marks].filter(Boolean).join(' · ');
}

/** Whether an attempt opens to be read; the others are gone on with. */
export const isOver = (a: Pick<Recorded, 'completed' | 'withdrawn'>): boolean => a.completed || a.withdrawn;

/** "89 min", "2 h", "2 h 30 min". */
export function duration(minutes: number): string {
  if (minutes < MINUTES_SHOWN_BELOW) return `${minutes} min`;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** The chip's words for an exam: the design names the primary exam in full. */
export function examLabel(exam: string): string {
  return EXAM_LABELS[exam] ?? exam;
}

const rank = (exam: string) => {
  const i = EXAM_ORDER.indexOf(exam);
  return i === -1 ? EXAM_ORDER.length : i;
};

const distinct = <T>(values: readonly T[]): T[] => [...new Set(values)];

/** All, then the exams the list has papers for; none when the list is empty. */
export function examChips(rows: readonly PastPaperRow[]): string[] {
  const exams = distinct(rows.map((r) => r.exam)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return exams.length ? ['All', ...exams] : [];
}

/** The subjects, years (newest first), papers and boards the list has, for the filter menus. */
export function filterOptions(rows: readonly PastPaperRow[]) {
  const sorted = (values: string[]) => [...values].sort((a, b) => a.localeCompare(b));
  return {
    subjects: sorted(distinct(rows.map((r) => r.subject))),
    years: distinct(rows.map((r) => r.year)).sort((a, b) => b - a),
    papers: sorted(distinct(rows.map((r) => r.paper))),
    boards: sorted(distinct(rows.map((r) => r.board))),
  };
}

const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);

/** Every searched word starts its own word of the row: "paper 2" needs a "2" besides the year. */
function matches(rowWords: readonly string[], wanted: readonly string[]): boolean {
  const left = [...rowWords];
  return wanted.every((w) => {
    const exact = left.indexOf(w);
    const at = exact !== -1 ? exact : left.findIndex((r) => r.startsWith(w));
    if (at === -1) return false;
    left.splice(at, 1);
    return true;
  });
}

/** The rows the filters keep. An exam the list no longer has keeps every exam. */
export function filterRows(rows: readonly PastPaperRow[], f: PaperFilters): PastPaperRow[] {
  const examKnown = rows.some((r) => r.exam === f.exam);
  const wanted = words(f.query);
  return rows.filter((r) => {
    if (f.saved && !r.saved) return false;
    if (examKnown && r.exam !== f.exam) return false;
    if (f.subject !== null && r.subject !== f.subject) return false;
    if (f.year !== null && r.year !== f.year) return false;
    if (f.paper !== null && r.paper !== f.paper) return false;
    if (f.board !== null && r.board !== f.board) return false;
    return matches(words(`${r.exam} ${r.subject} ${r.year} ${r.paper} ${r.board}`), wanted);
  });
}
