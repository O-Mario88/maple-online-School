/**
 * The learner's My applications page (Edwin's School Connect mockup 11, approved 19 Dec 2026): their exam registration
 * and admission applications as the page draws them, and how the Go API's answers become them. The school's acceptance
 * is always told apart from official registration, which only the examination board gives.
 */
import type { components } from '@/lib/api/schema';

import { dateLabel, whenLabel } from '../exams/apply/candidateStep';
import { APPLY_STEPS, type ApplyStep } from '../exams/apply/applySteps';
import { adaptDocumentsStep, type DocumentRow } from '../exams/apply/documentsStep';

type ApiExam = components['schemas']['ExamApplication'];
type ApiAdmission = components['schemas']['NetworkApplication'];
type ApiEvent = components['schemas']['ExamTimeline']['events'][number];
type Status = ApiExam['status'];

export interface MyApplicationsInput {
  exams: Pick<
    ApiExam,
    | 'id'
    | 'reference'
    | 'learner_name'
    | 'school_name'
    | 'exam'
    | 'year'
    | 'status'
    | 'draft_step'
    | 'next_action'
    | 'official'
    | 'requirement'
    | 'documents'
    | 'missing_documents'
    | 'guardian'
    | 'guardian_consent'
    | 'school_note'
    | 'correction_due_at'
    | 'submitted_at'
    | 'updated_at'
  >[];
  admissions: Pick<ApiAdmission, 'id' | 'school' | 'school_name' | 'status' | 'started_at' | 'submitted_at'>[];
  /** Each exam application's timeline, by its number; the page reads one when its row is opened. */
  timelines: Record<number, ApiEvent[]>;
}

export interface StatusStep {
  label: string;
  at: string;
  state: 'done' | 'current' | 'next';
}

export type NextAction = 'resubmit' | 'continue' | 'none' | 'visit' | 'pass' | 'confirmation';

export interface ExamDetail {
  /** "Not officially registered yet" until the centre records the board's evidence. */
  badge: string;
  official: boolean;
  submitted: string;
  lead: string;
  steps: StatusStep[];
  message: { text: string; from: string; at: string } | null;
  documents: DocumentRow[];
  editable: boolean;
  deadlines: { label: string; value: string; on: boolean }[];
  /** The next step in words, ending with the day it is due, when there is one. */
  next: { action: NextAction; text: string; due: string };
  /** What has to be done before the application can go again; empty when it can. */
  held: string;
  /** Where the learner left a draft. */
  step: ApplyStep;
  canWithdraw: boolean;
}

interface Row {
  id: number;
  number: string;
  school: string;
  status: string;
  closed: boolean;
  updated: string;
  changedAt: number;
}

export interface ExamRow extends Row {
  candidate: string;
  exam: string;
  year: string;
  detail: ExamDetail;
}

export interface AdmissionRow extends Row {
  schoolId: number;
  started: string;
  sent: string;
  line: string;
  /** The button's words, or empty when there is nothing for the learner to do. */
  action: string;
}

export interface MyApplicationsData {
  exams: ExamRow[];
  admissions: AdmissionRow[];
}

const STATUS: Record<Status, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_review: 'Under review',
  info_required: 'Information needed',
  returned: 'Correction required',
  waitlisted: 'Waiting list',
  accepted: 'Accepted by the school',
  appointment_scheduled: 'Visit booked',
  appointment_missed: 'Visit missed',
  verification_completed: 'Verified in person',
  official_pending: 'Awaiting the board',
  official_confirmed: 'Officially registered',
  rejected: 'Not accepted',
  withdrawn: 'Withdrawn',
  expired: 'Expired',
  unsuccessful: 'Not registered by the board',
};

const CLOSED: ReadonlySet<Status> = new Set<Status>(['rejected', 'withdrawn', 'expired', 'unsuccessful']);
const CORRECTING: ReadonlySet<Status> = new Set<Status>(['info_required', 'returned']);

const ADMISSION: Record<ApiAdmission['status'], { status: string; line: string; closed?: boolean }> = {
  started: { status: 'Not sent yet', line: 'Finish your application and send it to the school.' },
  submitted: { status: 'Submitted', line: 'The school is considering your application.' },
  admitted: { status: 'Place offered', line: 'The school offered you a place. It will tell you how to join.' },
  declined: { status: 'Not accepted', line: 'The school did not offer a place this time.', closed: true },
  enrolled: { status: 'Enrolled', line: 'The school confirmed that you joined.' },
};

const time = (iso?: string | null): number => (iso ? new Date(iso).getTime() : 0);
/** "Recent passport photo" inside a sentence; words in capitals keep them ("PLE result slip"). */
const inSentence = (label: string): string => (/^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label);

function andList(items: string[]): string {
  return items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** What has happened since it was last sent: a correction sends it through the school's review afresh. */
function sinceSent(events: ApiEvent[]): ApiEvent[] {
  const sent = events.map((e) => e.to).lastIndexOf('submitted');
  return sent < 0 ? events : events.slice(sent);
}

/** The four stages the mockup draws: sent, under review, where it stands now, and official registration. */
function statusSteps(status: Status, events: ApiEvent[]): StatusStep[] {
  const at = (to: Status): string => {
    const last = events.filter((e) => e.to === to).at(-1);
    return last ? whenLabel(last.at) : '';
  };
  const step = (label: string, when: string, state: StatusStep['state']): StatusStep => ({ label, at: when, state });
  const sent = step('Application submitted', at('submitted'), status === 'draft' || status === 'submitted' ? 'current' : 'done');
  const official = step('Officially registered', at('official_confirmed'), status === 'official_confirmed' ? 'done' : 'next');
  if (status === 'draft' || status === 'submitted') return [sent, step('Under review', '', 'next'), step('School’s decision', '', 'next'), official];
  if (status === 'under_review') return [sent, step('Under review', at('under_review'), 'current'), step('School’s decision', '', 'next'), official];
  const review = step('Under review', at('under_review'), 'done');
  if (CLOSED.has(status)) return [...[sent, review].filter((x) => x.at), step(STATUS[status], at(status), 'current')];
  if (status === 'official_confirmed') return [sent, review, step('Verified in person', at('verification_completed'), 'done'), official];
  return [sent, review, step(STATUS[status], at(status), 'current'), official];
}

/** Once the school accepts, the learner books their visit, then shows its pass; once registered, they have a confirmation. */
const AFTER_ACCEPTANCE: Partial<Record<Status, NextAction>> = { accepted: 'visit', appointment_missed: 'visit', appointment_scheduled: 'pass', official_confirmed: 'confirmation' };

function nextStep(app: MyApplicationsInput['exams'][number], back: string[]): ExamDetail['next'] {
  if (app.status === 'draft') return { action: 'continue', text: app.next_action, due: '' };
  if (!CORRECTING.has(app.status)) return { action: AFTER_ACCEPTANCE[app.status] ?? 'none', text: app.next_action, due: '' };
  const todo = back.length > 0 ? `Replace the ${andList(back.map(inSentence))}` : 'Check what the school asked for';
  const due = app.correction_due_at ? whenLabel(app.correction_due_at) : '';
  return { action: 'resubmit', text: due ? `${todo}, then resubmit your application by ` : `${todo}, then resubmit your application.`, due };
}

function examDetail(app: MyApplicationsInput['exams'][number], events: ApiEvent[]): ExamDetail {
  const correcting = CORRECTING.has(app.status);
  const files = adaptDocumentsStep(app);
  const back = files.rows.filter((r) => files.missing.includes(r.label));
  const now = sinceSent(events);
  const said = now.filter((e) => e.by === 'school' && e.note).at(-1);
  const { registration_closes_on: closes, exams_start_on: starts } = app.requirement;
  return {
    badge: app.official ? 'Officially registered' : 'Not officially registered yet',
    official: app.official,
    submitted: app.submitted_at ? whenLabel(app.submitted_at) : '',
    lead: correcting ? 'Your application is under review. Please make the requested correction and resubmit by the deadline.' : app.next_action,
    steps: statusSteps(app.status, now),
    message: said ? { text: said.note, from: app.school_name, at: whenLabel(said.at) } : null,
    documents: correcting && back.length > 0 ? back : files.rows.filter((r) => r.file),
    editable: files.editable,
    deadlines: [
      ...(app.correction_due_at ? [{ label: 'Correction deadline', value: whenLabel(app.correction_due_at), on: true }] : []),
      ...(closes ? [{ label: 'Final registration deadline', value: dateLabel(closes), on: false }] : []),
      ...(starts ? [{ label: `Exam date (${app.exam})`, value: dateLabel(starts), on: false }] : []),
    ],
    next: nextStep(app, back.map((r) => r.label)),
    held: correcting && back.length > 0 ? `Replace the ${andList(back.map((r) => inSentence(r.label)))} first.` : '',
    step: (APPLY_STEPS as readonly string[]).includes(app.draft_step ?? '') ? (app.draft_step as ApplyStep) : 'centre',
    canWithdraw: !CLOSED.has(app.status) && app.status !== 'official_confirmed',
  };
}

export function adaptMyApplications(input: MyApplicationsInput): MyApplicationsData {
  return {
    exams: input.exams.map((app) => ({
      id: app.id,
      number: app.reference,
      candidate: app.learner_name,
      school: app.school_name,
      exam: app.exam,
      year: String(app.year),
      status: STATUS[app.status],
      closed: CLOSED.has(app.status),
      updated: app.updated_at ? whenLabel(app.updated_at) : '',
      changedAt: time(app.updated_at),
      detail: examDetail(app, input.timelines[app.id] ?? []),
    })),
    admissions: input.admissions.map((a) => {
      const changed = a.submitted_at ?? a.started_at;
      const { status, line, closed = false } = ADMISSION[a.status];
      return {
        id: a.id,
        number: `AD-${String(a.id).padStart(5, '0')}`,
        school: a.school_name,
        schoolId: a.school,
        status,
        line,
        closed,
        started: whenLabel(a.started_at),
        sent: a.submitted_at ? whenLabel(a.submitted_at) : '',
        updated: whenLabel(changed),
        changedAt: time(changed),
        action: a.status === 'started' ? 'Continue application' : '',
      };
    }),
  };
}

export const ALL_STATUSES = 'All statuses';
export type SortOrder = 'newest' | 'oldest';

/** The statuses the filter offers: only those the list has. */
export function statusesOf(rows: readonly Row[]): string[] {
  return [ALL_STATUSES, ...new Set(rows.map((r) => r.status))];
}

export function listed<R extends Row>(rows: readonly R[], status: string, sort: SortOrder): R[] {
  const kept = rows.filter((r) => status === ALL_STATUSES || r.status === status);
  return kept.sort((a, b) => (sort === 'newest' ? b.changedAt - a.changedAt : a.changedAt - b.changedAt));
}
