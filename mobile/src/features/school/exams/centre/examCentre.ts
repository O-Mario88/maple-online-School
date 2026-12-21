/**
 * The school's Exam centre setup (Edwin's School Connect mockup 15, approved 19 Dec 2026): the Go API's answer as the
 * page draws it. Maple verifies the centre, its venues and its documents; the board (UNEB) is only named.
 */
import { sizeLabel } from '@/features/learner/exams/apply/documentsStep';
import type { components } from '@/lib/api/schema';

export type ExamCentreInput = components['schemas']['ExamCentreSetup'];
type ApiVenue = ExamCentreInput['venues'][number];
type ApiFile = NonNullable<ExamCentreInput['documents'][number]['file']>;
export type VisitKind = ExamCentreInput['visits'][number]['kind'];

export interface CentreDocument {
  key: string;
  label: string;
  title: string;
  meta: string;
  status: { label: string; tone: 'good' | 'waiting' | 'bad' };
  /** Why Maple sent it back. */
  note: string;
  file: { id: number; name: string } | null;
}

export interface CentreVenue extends ApiVenue {
  title: string;
  type: string;
  capacity: string;
  status: string;
}

export interface CentreVisit {
  key: string;
  kind: VisitKind;
  venue: number | null;
  label: string;
  /** Empty until the school proposes a date. */
  when: string;
  /** What the date form starts from, in East African Time. */
  day: string;
  time: string;
}

export interface ExamCentrePage {
  name: string;
  facts: string[];
  board: string;
  verified: boolean;
  badge: string;
  exam: string;
  year: number;
  examOptions: { value: string; label: string }[];
  yearOptions: { value: number; label: string }[];
  /** Maple keeps the board's requirements for the sitting, so it can be set up. */
  open: boolean;
  window: string;
  deadline: string;
  sitting: string;
  rooms: { label: string; value: string }[];
  offer: ExamCentreInput['offer'];
  /** The board's last day to register. */
  boardDeadline: string;
  venues: CentreVenue[];
  hasMain: boolean;
  documents: CentreDocument[];
  charges: { rows: { label: string; amount: string }[]; total: { label: string; amount: string } | null; own: string };
  visits: CentreVisit[];
  ready: { title: string; line: string; tone: 'good' | 'waiting'; canSend: boolean };
}

const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NOT_SET = 'Not set';

/** Every centre Maple verifies keeps East African Time; the date's UTC fields read it. */
const eat = (iso: string) => new Date(new Date(iso).getTime() + EAT_OFFSET_MS);
const count = (n: number) => n.toLocaleString('en-US');

function day(key: string, year = true): string {
  const d = new Date(`${key}T00:00:00Z`);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year ? ` ${d.getUTCFullYear()}` : ''}`;
}

const dayKey = (iso: string) => eat(iso).toISOString().slice(0, 10);

function dateOnly(iso: string): string {
  const d = eat(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "10:00 AM" */
export function hour(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** The moment of a day and an hour in East African Time. */
export const visitTime = (key: string, hhmm: string): string => new Date(`${key}T${hhmm}:00+03:00`).toISOString();

/** Whether a picked day is on the calendar ("2027-02-31" isn't). */
export function realDay(key: string): boolean {
  const d = new Date(`${key}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

/** A whole number typed with or without its thousands apart, or null. */
export function wholeNumber(text: string): number | null {
  const plain = text.replace(/[,\s]/g, '');
  return /^\d{1,9}$/.test(plain) ? Number(plain) : null;
}

function windowLabel(w: ExamCentreInput['window'], year: number): string {
  if (!year) return '';
  if (!w?.starts_on) return `${year} sitting`;
  const month = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1];
  const [from, to] = [month(w.starts_on), month(w.ends_on ?? w.starts_on)];
  return `${from === to ? from : `${from} – ${to}`} ${year}`;
}

function sittingLabel(w: ExamCentreInput['window']): string {
  if (!w?.starts_on) return 'Not published yet';
  return w.ends_on ? `${day(w.starts_on, false)} – ${day(w.ends_on)}` : `From ${day(w.starts_on)}`;
}

const FILE_STATUS: Record<ApiFile['status'], CentreDocument['status']> = {
  accepted: { label: 'Verified', tone: 'good' },
  pending: { label: 'Uploaded', tone: 'waiting' },
  rejected: { label: 'Replace', tone: 'bad' },
};

function documentRow({ key, label, required, file }: ExamCentreInput['documents'][number]): CentreDocument {
  if (!file) return { key, label, title: label, meta: required ? 'Required' : 'Optional', status: { label: 'Not uploaded', tone: 'waiting' }, note: '', file: null };
  return {
    key,
    label,
    title: file.file_name,
    meta: `${sizeLabel(file.size_bytes)} · Uploaded ${dateOnly(file.uploaded_at)}`,
    status: FILE_STATUS[file.status],
    note: file.status === 'rejected' ? file.note : '',
    file: { id: file.id, name: file.file_name },
  };
}

function charges({ fees, offer, venues }: ExamCentreInput): ExamCentrePage['charges'] {
  const own = offer ? count(offer.centre_charge_ugx) : '';
  if (!fees) return { rows: [], total: null, own };
  const annexes = venues.filter((v) => v.kind === 'annex');
  const rows = [
    { label: 'External sitting fee (per candidate)', each: fees.board_ugx },
    { label: 'Centre inspection fee (per centre)', each: fees.inspection_ugx },
    ...annexes.map((v) => ({ label: `Annex centre registration (${v.code})`, each: fees.annex_ugx })),
  ].filter((r) => r.each > 0);
  const places = offer?.capacity ?? 0;
  return {
    rows: rows.map((r) => ({ label: r.label, amount: count(r.each) })),
    total: places > 0 ? { label: `Total (est. for ${count(places)} candidates)`, amount: count(fees.board_ugx * places + fees.inspection_ugx + fees.annex_ugx * annexes.length) } : null,
    own,
  };
}

function visits({ venues, visits: set }: ExamCentreInput): CentreVisit[] {
  const row = (kind: VisitKind, venue: number | null, label: string): CentreVisit => {
    const at = set.find((v) => v.kind === kind && v.venue === venue)?.starts_at;
    const time = at ? eat(at).toISOString().slice(11, 16) : '';
    return { key: `${kind}-${venue ?? 0}`, kind, venue, label, when: at ? `${day(dayKey(at))} · ${hour(time)}` : '', day: at ? dayKey(at) : '', time };
  };
  return [
    row('inspection', null, 'Inspection (main centre)'),
    ...venues.filter((v) => v.kind === 'annex').map((v) => row('annex', v.id, `Annex inspection (${v.code})`)),
    row('meeting', null, 'Verification meeting'),
  ];
}

function readiness({ missing, submission, documents }: ExamCentreInput, open: boolean): ExamCentrePage['ready'] {
  if (submission?.status === 'submitted') {
    return { title: 'With Maple for verification', line: `Sent ${dateOnly(submission.submitted_at)}. Maple answers here once it has checked your centre.`, tone: 'waiting', canSend: false };
  }
  if (!open) return { title: 'No sitting to set up yet', line: 'Maple opens a sitting once the board publishes its requirements.', tone: 'waiting', canSend: false };
  if (missing.length > 0) return { title: 'Not ready yet', line: missing.join(' '), tone: 'waiting', canSend: false };
  if (submission?.status === 'returned') return { title: 'Maple asked for a correction', line: submission.note || 'Check your details, then send them again.', tone: 'waiting', canSend: true };
  const checked = documents.every((d) => d.file?.status === 'accepted');
  return {
    title: 'Ready for verification',
    line: checked ? 'All required details are complete and documents are verified.' : 'All required details are complete. Maple checks the documents next.',
    tone: 'good',
    canSend: true,
  };
}

export function adaptExamCentre(x: ExamCentreInput): ExamCentrePage {
  const { centre, offer, window: w } = x;
  const exam = x.exams.find((e) => e.code === x.exam);
  const open = x.year > 0;
  const number = centre?.centre_number || 'No number yet';
  return {
    name: centre?.name ?? '',
    facts: [`School code: ${number}`, ...(centre?.district ? [`District: ${centre.district}`] : []), ...(centre?.country ? [`Country: ${centre.country}`] : [])],
    board: exam?.board ?? '',
    verified: centre?.verified ?? false,
    badge: `${number} · ${centre?.verified ? 'Verified' : 'Not verified yet'}`,
    exam: x.exam,
    year: x.year,
    examOptions: x.exams.map((e) => ({ value: e.code, label: `${e.code} (${e.name})` })),
    yearOptions: (exam?.years ?? []).map((y) => ({ value: y, label: y === x.year ? windowLabel(w, y) : `${y} sitting` })),
    open,
    window: windowLabel(w, x.year),
    deadline: w ? day(offer?.register_by ?? w.closes_on) : 'Not published yet',
    sitting: sittingLabel(w),
    rooms: [
      { label: 'Classrooms', value: offer?.rooms ? count(offer.rooms) : NOT_SET },
      { label: 'Capacity per room', value: offer?.room_capacity ? count(offer.room_capacity) : NOT_SET },
      { label: 'Total external capacity', value: offer ? count(offer.capacity) : NOT_SET },
    ],
    offer,
    boardDeadline: w?.closes_on ?? '',
    venues: x.venues.map((v) => ({ ...v, title: v.kind === 'main' ? `${v.name} (Main)` : v.name, type: v.kind === 'main' ? 'Main' : 'Annex', capacity: count(v.places), status: v.verified ? 'Mapped' : 'With Maple' })),
    hasMain: x.venues.some((v) => v.kind === 'main'),
    documents: x.documents.map(documentRow),
    charges: charges(x),
    visits: visits(x),
    ready: readiness(x, open),
  };
}
