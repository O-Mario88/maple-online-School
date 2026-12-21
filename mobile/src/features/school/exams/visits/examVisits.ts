/**
 * The school's physical verification (Edwin's School Connect mockup 17, approved 19 Dec 2026): the Go API's day of
 * appointments and one candidate's visit as the page draws them. Marking a candidate verified says only that the school
 * checked them; official registration rests on the examination board's evidence.
 */
import { CHOICES, dateLabel } from '@/features/learner/exams/apply/candidateStep';
import { relationshipLabel, sizeLabel } from '@/features/learner/exams/apply/documentsStep';
import { clock, dayKey, longDate } from '@/features/learner/exams/visit/visit';
import { realDay, visitTime, wholeNumber } from '@/features/school/exams/centre/examCentre';
import { CATEGORY_OPTIONS, type StatusLabel } from '@/features/school/exams/review/examReview';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

export type ExamVisitsInput = components['schemas']['ExamVisitDay'];
export type ApiVisit = components['schemas']['ExamVisit'];
type Status = ApiVisit['application']['status'];
type Evidence = NonNullable<ApiVisit['application']['evidence']>;
export type EvidenceKind = Evidence['kind'];
export type Strokes = components['schemas']['SignatureStrokes'];

export interface VisitStatus extends StatusLabel {
  icon?: IconName;
}

export interface VisitRow {
  id: number;
  time: string;
  name: string;
  reference: string;
  status: VisitStatus;
}

export interface VisitDayPage {
  heading: string;
  date: string;
  count: string;
  previous: string | null;
  next: string | null;
  rows: VisitRow[];
  /** What the list says when nobody comes. */
  empty: string;
}

interface Fact {
  label: string;
  value: string;
}

/** A file the page can open. */
export interface VisitFile {
  id: number;
  name: string;
}

export interface OriginalRow {
  key: string;
  label: string;
  seen: boolean;
  /** The copy the candidate sent, to hold beside the original. */
  copy: VisitFile | null;
}

export interface EvidenceRow extends VisitFile {
  meta: string;
  note: string;
  status: VisitStatus;
  accepted: boolean;
}

export interface Registration {
  evidence: EvidenceRow | null;
  canUpload: boolean;
  canConfirm: boolean;
  /** Why registration can't be confirmed; empty when it can. */
  why: string;
  /** The registration recorded, once it is. */
  done: Fact[];
  /** The centre numbers Maple holds, which the evidence has to name. */
  centres: { registration: string; sitting: string };
  canSend: boolean;
  canRefuse: boolean;
}

export interface CheckInPage {
  id: number;
  name: string;
  reference: string;
  facts: (Fact & { icon: IconName })[];
  /** "Checked in at 09:02"; empty until they are. */
  checkedIn: string;
  /** The visit is still open, so its checks can change. */
  atVisit: boolean;
  /** The visit is open and the candidate is here. */
  canCheck: boolean;
  missed: boolean;
  originals: OriginalRow[];
  photo: VisitFile | null;
  /** "Identity matched: Aisha Nakato (EX-27020)"; empty until it is. */
  identity: string;
  /** The candidate signs for themselves. */
  self: boolean;
  signer: { name: string; relationship: string };
  signature: { strokes: Strokes; name: string; relationship: string; at: string } | null;
  slip: boolean;
  canVerify: boolean;
  /** What is left to check, or how the visit ended. */
  next: string;
  registration: Registration;
}

export interface RegistrationForm {
  kind: EvidenceKind;
  ref: string;
  on: string;
  registration: string;
  sitting: string;
}

export interface VisitTimesForm {
  day: string;
  from: string;
  to: string;
  minutes: number;
  places: string;
  location: string;
  office: string;
}

export interface VisitTimes {
  startsAt: string;
  endsAt: string;
  minutes: number;
  places: number;
  location: string;
  office: string;
  visits: number;
}

const NONE = 'Not given';
const PHOTO = 'photo';
const MINUTE_MS = 60_000;

export const EVIDENCE_KINDS: readonly { value: EvidenceKind; label: string }[] = [
  { value: 'index_number', label: 'Candidate’s index number' },
  { value: 'registration_receipt', label: 'Registration receipt' },
  { value: 'board_letter', label: 'The board’s letter' },
];

export const VISIT_LENGTHS = [15, 20, 30, 45, 60] as const;

const STATUS: Partial<Record<Status, VisitStatus>> = {
  appointment_scheduled: { label: 'Scheduled', tone: 'grey', icon: 'calendar' },
  appointment_missed: { label: 'Did not come', tone: 'red', icon: 'alert' },
  verification_completed: { label: 'Verified', tone: 'green', icon: 'tick' },
  official_pending: { label: 'With the board', tone: 'blue', icon: 'clock' },
  official_confirmed: { label: 'Registered', tone: 'green', icon: 'tick' },
  unsuccessful: { label: 'Not registered', tone: 'grey', icon: 'ban' },
};
const IN_PROGRESS: VisitStatus = { label: 'In progress', tone: 'green', icon: 'tick' };

const EVIDENCE_STATUS: Record<'pending' | 'accepted' | 'rejected', VisitStatus> = {
  pending: { label: 'To check', tone: 'orange', icon: 'clock' },
  accepted: { label: 'Verified', tone: 'green', icon: 'tick' },
  rejected: { label: 'Not accepted', tone: 'red', icon: 'alert' },
};

const AT_VISIT: readonly Status[] = ['appointment_scheduled', 'appointment_missed'];
const AWAITS_BOARD: readonly Status[] = ['verification_completed', 'official_pending'];

const dayOf = (iso: string) => dateLabel(dayKey(iso));
/** "Monday, 21 December 2026" as "Mon, 21 Dec 2026". */
const shortDay = (key: string) => `${longDate(key).slice(0, 3)}, ${dateLabel(key)}`;

const statusOf = ({ application, visit }: ApiVisit): VisitStatus =>
  AT_VISIT.includes(application.status) && visit.checked_in_at ? IN_PROGRESS : (STATUS[application.status] ?? { label: application.status, tone: 'grey' });

export function adaptDay(d: ExamVisitsInput): VisitDayPage {
  const n = d.appointments.length;
  return {
    heading: d.day === d.today ? 'Today’s appointments' : 'Appointments',
    date: shortDay(d.day),
    count: n === 0 ? 'No appointments' : `${n} appointment${n === 1 ? '' : 's'}`,
    previous: d.previous_day,
    next: d.next_day,
    rows: d.appointments.map((v) => ({
      id: v.application.id,
      time: v.application.appointment ? clock(v.application.appointment.starts_at) : '',
      name: v.application.learner_name,
      reference: v.application.reference,
      status: statusOf(v),
    })),
    empty: 'No candidate has booked a visit for this day.',
  };
}

function evidenceRow(e: NonNullable<ApiVisit['visit']['evidence']>): EvidenceRow {
  return {
    id: e.id,
    name: e.file_name,
    meta: `${sizeLabel(e.size_bytes)} · Uploaded ${clock(e.at)}, ${dayOf(e.at)}`,
    note: e.status === 'rejected' ? e.note : '',
    status: EVIDENCE_STATUS[e.status],
    accepted: e.status === 'accepted',
  };
}

function whyNot(status: Status, evidence: EvidenceRow | null): string {
  if (status === 'unsuccessful') return 'The board did not register this candidate.';
  if (!evidence) return 'Confirm is disabled until the registration evidence is uploaded and verified.';
  if (!evidence.accepted) return 'Confirm is disabled until the registration evidence is verified.';
  return AWAITS_BOARD.includes(status) ? '' : 'Confirm is disabled until the candidate is marked verified.';
}

function registrationOf({ application: a, visit }: ApiVisit): Registration {
  const evidence = visit.evidence ? evidenceRow(visit.evidence) : null;
  const centres = { registration: a.centre_number ?? '', sitting: a.sitting?.code ?? a.centre_number ?? '' };
  const board = AWAITS_BOARD.includes(a.status);
  const why = a.status === 'official_confirmed' ? '' : whyNot(a.status, evidence);
  const e = a.evidence;
  return {
    evidence,
    canUpload: board || (AT_VISIT.includes(a.status) && !!visit.checked_in_at),
    canConfirm: board && !why,
    why,
    done:
      a.status === 'official_confirmed' && e
        ? [
            { label: 'Evidence', value: EVIDENCE_KINDS.find((k) => k.value === e.kind)?.label ?? NONE },
            { label: 'Official reference', value: e.ref },
            { label: 'Reference date', value: e.on ? dateLabel(e.on) : NONE },
            { label: 'Registration centre number', value: centres.registration || NONE },
            { label: 'Sitting centre number', value: centres.sitting || NONE },
            { label: 'Confirmed', value: e.confirmed_at ? `${dayOf(e.confirmed_at)}, ${clock(e.confirmed_at)}` : NONE },
          ]
        : [],
    centres,
    canSend: a.status === 'verification_completed',
    canRefuse: board,
  };
}

function nextStep({ application: a, visit }: ApiVisit, self: boolean): string {
  switch (a.status) {
    case 'appointment_scheduled':
    case 'appointment_missed': {
      if (!visit.checked_in_at) return a.status === 'appointment_missed' ? 'The candidate did not come. They can book another time, or you can check them in now.' : 'Check the candidate in when they arrive.';
      const left = [
        ...(visit.originals.some((o) => !o.seen) ? ['see every original'] : []),
        ...(visit.identity_matched_at ? [] : ['confirm the identity']),
        ...(visit.signature ? [] : [self ? 'take the candidate’s signature' : 'take the guardian’s signature']),
      ];
      return left.length > 0 ? `Before marking the candidate verified: ${left.join(', ')}.` : '';
    }
    case 'unsuccessful':
      return 'The board did not register this candidate.';
    default:
      return '';
  }
}

export function adaptCheckIn(v: ApiVisit): CheckInPage {
  const { application: a, visit } = v;
  const guardian = a.guardian_consent.by || (typeof a.guardian?.name === 'string' ? a.guardian.name : '');
  const self = !guardian;
  const file = (key: string): VisitFile | null => {
    const d = a.documents.find((x) => x.key === key);
    return d ? { id: d.id, name: d.file_name } : null;
  };
  const atVisit = AT_VISIT.includes(a.status);
  const sign = visit.signature;
  return {
    id: a.id,
    name: a.learner_name,
    reference: a.reference,
    facts: [
      { icon: 'user', label: 'Candidate type', value: CATEGORY_OPTIONS.find((c) => c.value === (a.requirement.category ?? 'private'))?.label ?? NONE },
      { icon: 'cap', label: 'Intended sitting', value: `${a.exam} ${a.year}` },
      { icon: 'pin', label: 'Sitting centre', value: a.sitting?.code ?? (a.centre_number || NONE) },
    ],
    checkedIn: visit.checked_in_at ? `Checked in at ${clock(visit.checked_in_at)}` : '',
    atVisit,
    canCheck: atVisit && !!visit.checked_in_at,
    missed: a.status === 'appointment_missed',
    originals: visit.originals.map((o) => ({ ...o, copy: file(o.key) })),
    photo: file(PHOTO),
    identity: visit.identity_matched_at ? `Identity matched: ${a.learner_name} (${a.reference})` : '',
    self,
    signer: { name: guardian || a.learner_name, relationship: self ? 'Candidate' : relationshipLabel(a.guardian?.relationship) || 'Guardian' },
    signature: sign ? { strokes: sign.strokes, name: sign.name, relationship: sign.relationship, at: `${clock(sign.signed_at)}, ${dayOf(sign.signed_at)}` } : null,
    slip: visit.ready,
    canVerify: atVisit && visit.ready,
    next: nextStep(v, self),
    registration: registrationOf(v),
  };
}

/** The registration as it is sent, or what is still wrong with it. */
export function checkRegistration(f: RegistrationForm, today: string): RegistrationForm | string {
  const ref = f.ref.trim();
  const registration = f.registration.trim().toUpperCase();
  const sitting = f.sitting.trim().toUpperCase();
  if (!ref) return 'Give the board’s reference on the evidence.';
  if (!realDay(f.on) || f.on > today) return 'Give the date on the evidence, not one to come.';
  if (!registration || !sitting) return 'Give both centre numbers on the evidence.';
  return { ...f, ref, registration, sitting };
}

const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A stretch of visit times as it is sent, or what is still wrong with it. */
export function checkTimes(f: VisitTimesForm): VisitTimes | string {
  const places = wholeNumber(f.places.trim());
  const location = f.location.trim();
  if (!realDay(f.day)) return 'Choose a day on the calendar.';
  if (!HOUR.test(f.from.trim()) || !HOUR.test(f.to.trim())) return 'Give the times as hours and minutes, such as 09:00.';
  const startsAt = visitTime(f.day, f.from.trim());
  const endsAt = visitTime(f.day, f.to.trim());
  const long = (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / MINUTE_MS;
  if (long <= 0) return 'The last visit has to end after the first one starts.';
  if (long % f.minutes !== 0) return `Visits of ${f.minutes} minutes don’t fill that time exactly.`;
  if (!places) return 'Say how many candidates come at each time.';
  if (!location) return 'Say where candidates come.';
  return { startsAt, endsAt, minutes: f.minutes, places, location, office: f.office.trim(), visits: long / f.minutes };
}

export const SIGNERS: readonly string[] = [...CHOICES.relationship.map((r) => r.label), 'Candidate'];
