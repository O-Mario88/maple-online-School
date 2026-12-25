/**
 * The school's application review (Edwin's School Connect mockup 16, approved 19 Dec 2026): the Go API's queue and one
 * candidate as the page draws them. Inviting a candidate accepts them at the school; it is never official registration.
 */
import { CHOICES, dateLabel } from '@/features/learner/exams/apply/candidateStep';
import { relationshipLabel } from '@/features/learner/exams/apply/documentsStep';
import { clock, dayKey } from '@/features/learner/exams/visit/visit';
import { realDay } from '@/features/school/exams/dates';
import type { components, paths } from '@/lib/api/schema';

export type ExamReviewInput = components['schemas']['ExamReviewQueue'];
export type ReviewApplication = components['schemas']['ExamApplication'];
type Query = NonNullable<paths['/api/v1/schools/{school}/exam-applications/']['parameters']['query']>;
export type QueueName = NonNullable<Query['queue']>;
export type Category = NonNullable<Query['category']>;
type Status = ReviewApplication['status'];

export type Tone = 'green' | 'orange' | 'red' | 'blue' | 'grey';
export interface StatusLabel {
  label: string;
  tone: Tone;
}

export interface QueueRow {
  id: number;
  reference: string;
  name: string;
  school: string;
  status: StatusLabel;
  submitted: string;
}

export interface QueuePage {
  title: string;
  subtitle: string;
  heading: string;
  inQueue: string;
  exam: string;
  year: number;
  examOptions: { value: string; label: string }[];
  yearOptions: { value: number; label: string }[];
  rows: QueueRow[];
  range: string;
  page: number;
  pages: number;
  /** What the list says when it has no one. */
  empty: string;
}

export interface ReviewDocument {
  key: string;
  kind: 'form' | 'file' | 'consent';
  label: string;
  status: StatusLabel;
  note: string;
  file: { id: number; name: string } | null;
}

export interface CandidatePage {
  id: number;
  reference: string;
  name: string;
  type: string;
  status: StatusLabel;
  facts: { label: string; value: string }[];
  venue: { label: string; value: string }[];
  documents: ReviewDocument[];
  consent: { guardian: string; state: string; date: string };
  form: { sections: { title: string; facts: { label: string; value: string }[] }[]; subjects: string[] };
  canCorrect: boolean;
  canInvite: boolean;
  /** Why no decision can be made now; empty while one can. */
  next: string;
  sitting: string;
  sitsAt: string;
  board: string;
  /** Opening a document of an application nobody has read yet starts its review. */
  unread: boolean;
  waitlisted: boolean;
  /** The last day registration is open, for the correction's date. */
  closesOn: string;
  /** Null when the centre has set no limit for the sitting. */
  places: { left: number | null; capacity: number | null; openVisits: number };
}

export interface Correction {
  note: string;
  documents: number[];
  /** A day, or empty for no date. */
  due: string;
}

const NONE = 'Not given';
const CLASS: Record<string, string> = { PLE: 'P.7', UCE: 'S.4', UACE: 'S.6' };

export const CATEGORY_OPTIONS: readonly { value: Category; label: string }[] = [
  { value: 'private', label: 'External candidate' },
  { value: 'school', label: 'School candidate' },
  { value: 'resit', label: 'Resit candidate' },
];

export const QUEUE_OPTIONS: readonly { value: QueueName; label: string }[] = [
  { value: 'pending', label: 'All queue (pending review)' },
  { value: 'review', label: 'To review' },
  { value: 'correction', label: 'Needs correction' },
  { value: 'waitlist', label: 'Waiting list' },
  { value: 'accepted', label: 'Invited for verification' },
  { value: 'verified', label: 'Verified in person' },
  { value: 'registered', label: 'Officially registered' },
  { value: 'closed', label: 'Closed' },
];

const STATUS: Record<Status, StatusLabel> = {
  draft: { label: 'Draft', tone: 'grey' },
  submitted: { label: 'Pending review', tone: 'orange' },
  under_review: { label: 'Pending review', tone: 'orange' },
  info_required: { label: 'Needs correction', tone: 'red' },
  returned: { label: 'Needs correction', tone: 'red' },
  waitlisted: { label: 'Waiting list', tone: 'blue' },
  accepted: { label: 'Invited', tone: 'blue' },
  appointment_scheduled: { label: 'Visit booked', tone: 'blue' },
  appointment_missed: { label: 'Visit missed', tone: 'red' },
  verification_completed: { label: 'Verified', tone: 'green' },
  official_pending: { label: 'With the board', tone: 'blue' },
  official_confirmed: { label: 'Registered', tone: 'green' },
  rejected: { label: 'Not accepted', tone: 'grey' },
  withdrawn: { label: 'Withdrawn', tone: 'grey' },
  expired: { label: 'Expired', tone: 'grey' },
  unsuccessful: { label: 'Not registered', tone: 'grey' },
};

const NEXT: Partial<Record<Status, string>> = {
  accepted: 'Invited. The candidate books a visit and brings their original documents.',
  appointment_missed: 'The candidate missed their visit and has to book another time.',
  verification_completed: 'Original documents checked. Record the registration once the board confirms it.',
  official_pending: 'Registration sent to the board. Record its evidence once the board confirms it.',
  official_confirmed: 'Officially registered, on the board’s evidence.',
  rejected: 'Your school did not accept this application.',
  withdrawn: 'The candidate withdrew this application.',
  expired: 'Registration closed before this application was completed.',
  unsuccessful: 'The board did not register this application.',
};

const PROVIDED: StatusLabel = { label: 'Provided', tone: 'green' };
const REVIEWABLE: readonly Status[] = ['submitted', 'under_review'];

/** "14 Dec 2026", as the centre's own clock has it. */
const dayOf = (iso: string) => dateLabel(dayKey(iso));
const whenOf = (iso: string) => `${dayOf(iso)}, ${clock(iso)}`;
const count = (n: number) => n.toLocaleString('en-US');
const typeOf = (category: Category | undefined) => CATEGORY_OPTIONS.find((c) => c.value === (category ?? 'private'))?.label ?? '';
const said = (v: unknown) => (typeof v === 'string' && v.trim() ? v : NONE);

export function pageNumbers(page: number, pages: number): number[] {
  const shown = Math.min(5, pages);
  const from = Math.max(1, Math.min(page - 2, pages - shown + 1));
  return Array.from({ length: shown }, (_, i) => from + i);
}

export function adaptQueue(q: ExamReviewInput, filters: { category: Category; queue: QueueName }): QueuePage {
  const type = typeOf(filters.category);
  const sitting = [q.exam, q.year || ''].filter(Boolean).join(' ');
  const pages = Math.max(1, Math.ceil(q.count / q.page_size));
  const from = (q.page - 1) * q.page_size + 1;
  const level = CLASS[q.exam] ? `${q.exam} (${CLASS[q.exam]})` : q.exam;
  return {
    title: `${q.exam} ${type.toLowerCase()} review queue`.trim(),
    subtitle: `Review and verify ${level} ${type.toLowerCase()} registration applications${q.year ? ` for the ${q.year} national examinations` : ''}.`,
    heading: `${type} review queue (${sitting})`,
    inQueue: filters.queue === 'pending' ? `${count(q.count)} in queue` : `${count(q.count)} in this list`,
    exam: q.exam,
    year: q.year,
    examOptions: q.exams.map((e) => ({ value: e.code, label: CLASS[e.code] ? `${e.code} (${CLASS[e.code]})` : e.code })),
    yearOptions: (q.exams.find((e) => e.code === q.exam)?.years ?? []).map((y) => ({ value: y, label: String(y) })),
    rows: q.results.map((a) => ({
      id: a.id,
      reference: a.reference,
      name: a.learner_name,
      school: a.school_name,
      status: STATUS[a.status],
      submitted: a.submitted_at ? whenOf(a.submitted_at) : '',
    })),
    range: q.results.length > 0 ? `Showing ${count(from)}–${count(from + q.results.length - 1)} of ${count(q.count)} candidates` : '',
    page: q.page,
    pages,
    empty: q.year ? 'No candidates in this list.' : `Maple has no ${q.exam} sitting open yet.`,
  };
}

function fileRow(a: ReviewApplication, spec: { key: string; label: string; required: boolean }): ReviewDocument {
  const d = a.documents.find((x) => x.key === spec.key);
  const status: StatusLabel = d
    ? d.status === 'rejected'
      ? { label: 'Needs replacing', tone: 'red' }
      : d.status === 'accepted'
        ? { label: 'Accepted', tone: 'green' }
        : PROVIDED
    : { label: spec.required ? 'Not sent' : 'Not sent (optional)', tone: spec.required ? 'red' : 'grey' };
  return { key: spec.key, kind: 'file', label: spec.label, status, note: d?.status === 'rejected' ? d.note : '', file: d ? { id: d.id, name: d.file_name } : null };
}

const CONSENT: Record<ReviewApplication['guardian_consent']['status'], StatusLabel> = {
  approved: PROVIDED,
  requested: { label: 'Waiting', tone: 'orange' },
  declined: { label: 'Declined', tone: 'red' },
  none: { label: 'Not asked', tone: 'grey' },
};

function nextStep(a: ReviewApplication): string {
  if (a.status === 'returned' || a.status === 'info_required') {
    const due = a.correction_due_at ? `The candidate has until ${whenOf(a.correction_due_at)} to send it again.` : 'The candidate has to send it again.';
    return `${a.updated_at ? `Sent back on ${dayOf(a.updated_at)}. ` : ''}${due}`;
  }
  if (a.status === 'appointment_scheduled') return a.appointment ? `Visit booked for ${whenOf(a.appointment.starts_at)}.` : 'Visit booked.';
  if (REVIEWABLE.includes(a.status) && a.missing_documents.length > 0) return `Request a correction first: ${a.missing_documents.join(', ')}.`;
  return NEXT[a.status] ?? '';
}

const choice = (list: readonly { value: string; label: string }[], v: unknown) => list.find((x) => x.value === v)?.label ?? NONE;

function formOf(a: ReviewApplication, q: Pick<ExamReviewInput, 'subjects'>): CandidatePage['form'] {
  const p = a.personal ?? {};
  const s = a.academic ?? {};
  const g = a.guardian ?? {};
  return {
    sections: [
      {
        title: 'Candidate',
        facts: [
          { label: 'Full name', value: p.full_name ? said(p.full_name) : a.learner_name },
          { label: 'Date of birth', value: typeof p.date_of_birth === 'string' ? dateLabel(p.date_of_birth) || NONE : NONE },
          { label: 'Gender', value: choice(CHOICES.gender, p.gender) },
          { label: 'Nationality', value: said(p.nationality) },
          { label: choice(CHOICES.id_type, p.id_type) === NONE ? 'Identity number' : choice(CHOICES.id_type, p.id_type), value: said(p.id_number) },
        ],
      },
      {
        title: 'Schooling',
        facts: [
          { label: 'Learns at', value: said(s.current_school) },
          { label: 'Previous school', value: said(s.previous_school) },
          { label: 'Last level completed', value: said(s.completed_level) },
        ],
      },
      {
        title: 'Parent or guardian',
        facts: [
          { label: 'Name', value: said(g.name) },
          { label: 'Relationship', value: relationshipLabel(g.relationship) || NONE },
          { label: 'Phone', value: said(g.phone) },
          { label: 'Email', value: said(g.email) },
        ],
      },
    ],
    subjects: (a.subjects ?? []).map((code) => q.subjects.find((x) => x.code === code)?.name ?? code),
  };
}

export function adaptCandidate(a: ReviewApplication, q: Pick<ExamReviewInput, 'subjects' | 'places' | 'exams'>): CandidatePage {
  const sitting = `${a.exam} ${a.year}`;
  const type = typeOf(a.requirement.category);
  const venue = a.sitting ?? null;
  const relation = relationshipLabel(a.guardian?.relationship);
  const guardian = a.guardian_consent.by || (typeof a.guardian?.name === 'string' ? a.guardian.name : '');
  const reviewable = REVIEWABLE.includes(a.status);
  const consentAt = a.guardian_consent.at;
  return {
    id: a.id,
    reference: a.reference,
    name: a.learner_name,
    type: `${type} (${sitting})`,
    status: STATUS[a.status],
    facts: [
      { label: 'Reference no.', value: a.reference },
      { label: 'Centre of entry (school)', value: a.school_name },
      { label: 'Centre code', value: a.centre_number || NONE },
    ],
    venue: [
      { label: 'Sitting centre (exam venue)', value: venue?.name ?? 'Not chosen' },
      { label: 'Sitting centre code', value: venue?.code ?? NONE },
    ],
    documents: [
      { key: 'form', kind: 'form', label: `Registration form (${sitting})`, status: PROVIDED, note: '', file: null },
      ...a.requirement.documents.map((spec) => fileRow(a, spec)),
      { key: 'consent', kind: 'consent', label: `Guardian consent (${type.toLowerCase()})`, status: CONSENT[a.guardian_consent.status], note: '', file: null },
    ],
    consent: {
      guardian: guardian ? `${guardian}${relation ? ` (${relation})` : ''}` : NONE,
      state: CONSENT[a.guardian_consent.status].label,
      date: consentAt ? dayOf(consentAt) : '',
    },
    form: formOf(a, q),
    canCorrect: reviewable,
    canInvite: (reviewable || a.status === 'waitlisted') && a.missing_documents.length === 0,
    next: nextStep(a),
    sitting,
    sitsAt: venue ? `${venue.name} (${venue.code})` : a.school_name,
    board: q.exams.find((e) => e.code === a.exam)?.board ?? 'the board',
    unread: a.status === 'submitted',
    waitlisted: a.status === 'waitlisted',
    closesOn: a.requirement.registration_closes_on ?? '',
    places: { left: q.places.capacity === null ? null : Math.max(0, q.places.capacity - q.places.taken), capacity: q.places.capacity, openVisits: q.places.open_visits },
  };
}

/** The correction as it is sent, or what is still wrong with it. */
export function checkCorrection(c: Correction): Correction | string {
  const note = c.note.trim();
  if (!note) return 'Say what the candidate has to correct.';
  if (c.due && !realDay(c.due)) return 'Choose a date on the calendar.';
  return { ...c, note };
}
