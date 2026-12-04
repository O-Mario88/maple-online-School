/**
 * The past papers list (/learn/past-papers): the practice papers the API serves
 * (GET /api/v1/learner/practice-papers/) as the design's rows, with the design's exam chips, search and
 * Subject / Year / Paper / Board filters. Each practice question is one mark, so a paper's marks are its
 * question count. Maple records no saved papers, downloads, attempts or progress, so those are left out.
 */
import type { components } from '@/lib/api/schema';

type ApiSummary = components['schemas']['PracticePaperList']['papers'][number];

export interface PastPaperRow {
  id: string;
  exam: string;
  subject: string;
  year: number;
  paper: string;
  minutes: number;
  marks: number;
  /** The examining body, e.g. UNEB. */
  board: string;
}

/** What the learner has narrowed the list to; null is All. */
export interface PaperFilters {
  exam: string;
  query: string;
  subject: string | null;
  year: number | null;
  paper: string | null;
  board: string | null;
}

export const ALL_FILTERS: PaperFilters = { exam: 'All', query: '', subject: null, year: null, paper: null, board: null };

/** Uganda's exams in the order a learner sits them; any other exam follows. */
const EXAM_ORDER = ['PLE', 'UCE', 'UACE'];
const EXAM_LABELS: Readonly<Record<string, string>> = { PLE: 'Primary (PLE)' };
const MINUTES_PER_HOUR = 60;
/** Papers shorter than an hour and a half read better in minutes ("89 min", not "1 h 29 min"). */
const MINUTES_SHOWN_BELOW = 90;

/** The examining body from a board in the address ("uneb-uce" is UNEB's UCE). */
export function boardOf(slug: string): string {
  return slug.split('-')[0].toUpperCase();
}

export function pastPaperRows(papers: readonly ApiSummary[]): PastPaperRow[] {
  return papers.map((p) => ({
    id: String(p.id),
    exam: p.exam,
    subject: p.subject_name,
    year: p.year,
    paper: p.paper,
    minutes: p.minutes,
    marks: p.questions,
    board: boardOf(p.board),
  }));
}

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
    if (examKnown && r.exam !== f.exam) return false;
    if (f.subject !== null && r.subject !== f.subject) return false;
    if (f.year !== null && r.year !== f.year) return false;
    if (f.paper !== null && r.paper !== f.paper) return false;
    if (f.board !== null && r.board !== f.board) return false;
    return matches(words(`${r.exam} ${r.subject} ${r.year} ${r.paper} ${r.board}`), wanted);
  });
}
