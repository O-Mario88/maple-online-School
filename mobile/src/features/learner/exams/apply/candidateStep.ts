/**
 * Step 2 of the exam application, Candidate (Edwin's School Connect mockup 07, approved 19 Dec 2026): the candidate's
 * details as the exam records should show them, their school history, their guardian's contact and where the
 * guardian's consent stands. The learner types the details; the consent is given only by a parent linked to them,
 * from their own account.
 */
import type { components } from '@/lib/api/schema';

type ApiApplication = components['schemas']['ExamApplication'];
type Details = Record<string, unknown>;

export type CandidateStepInput = Pick<ApiApplication, 'id' | 'reference' | 'status' | 'learner_name' | 'guardian_consent'> & {
  personal?: Details;
  academic?: Details;
  guardian?: Details;
};

export const PERSONAL = ['full_name', 'date_of_birth', 'gender', 'nationality', 'id_type', 'id_number'] as const;
export const ACADEMIC = ['current_school', 'class', 'enrolled_from', 'enrolled_to', 'previous_school'] as const;
export const GUARDIAN = ['name', 'relationship', 'phone', 'email'] as const;

export interface CandidateForm {
  personal: Record<(typeof PERSONAL)[number], string>;
  academic: Record<(typeof ACADEMIC)[number], string>;
  guardian: Record<(typeof GUARDIAN)[number], string>;
}
export type FormPart = keyof CandidateForm;

export interface ConsentCard {
  tone: 'good' | 'waiting' | 'declined' | 'none';
  title: string;
  line: string;
  canAsk: boolean;
}

export interface CandidateStepData {
  applicationId: number;
  reference: string;
  editable: boolean;
  form: CandidateForm;
  consent: ConsentCard;
}

/** The choices the mockup's dropdowns offer, as the API stores them. */
export const CHOICES = {
  gender: [
    { value: 'female', label: 'Female' },
    { value: 'male', label: 'Male' },
  ],
  nationality: ['Ugandan', 'Kenyan', 'Tanzanian', 'Rwandan', 'Burundian', 'South Sudanese', 'Congolese', 'Other'].map((n) => ({ value: n, label: n })),
  id_type: [
    { value: 'national_id', label: 'National ID' },
    { value: 'passport', label: 'Passport' },
    { value: 'birth_certificate', label: 'Birth certificate' },
    { value: 'student_pass', label: 'Student pass' },
  ],
  class: ['P7', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6'].map((c) => ({ value: c, label: c })),
  relationship: [
    { value: 'mother', label: 'Mother' },
    { value: 'father', label: 'Father' },
    { value: 'guardian', label: 'Guardian' },
    { value: 'grandparent', label: 'Grandparent' },
    { value: 'sibling', label: 'Brother or sister' },
    { value: 'relative', label: 'Other relative' },
  ],
} as const;

/** Every field but these must be filled before Continue. */
const OPTIONAL = new Set(['academic.previous_school', 'academic.enrolled_to']);
const EDITABLE = new Set(['draft', 'info_required', 'returned']);
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(v: unknown): string {
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
}

function part<K extends string>(keys: readonly K[], saved: Details | undefined): Record<K, string> {
  return Object.fromEntries(keys.map((k) => [k, text(saved?.[k])])) as Record<K, string>;
}

/** "10 Dec 2026, 9:24 AM" in the reader's own time zone. */
export function whenLabel(iso: string): string {
  const d = new Date(iso);
  const hour = d.getHours() % 12 || 12;
  const minute = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hour}:${minute} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

/** "2024-01" as "Jan 2024"; an empty month is the present. */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return y && m ? `${MONTHS[m - 1]} ${y}` : 'Present';
}

/** "2011-03-14" as "14 Mar 2011". */
export function dateLabel(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : '';
}

export function consentCard(c: ApiApplication['guardian_consent'], editable: boolean): ConsentCard {
  switch (c.status) {
    case 'approved':
      return { tone: 'good', title: 'Consent received', line: `${c.by || 'Your guardian'} approved on ${c.at ? whenLabel(c.at) : 'Maple'}.`, canAsk: false };
    case 'declined':
      return { tone: 'declined', title: 'Consent declined', line: `${c.by || 'Your guardian'} declined${c.at ? ` on ${whenLabel(c.at)}` : ''}. Talk with them, then ask again.`, canAsk: editable };
    case 'requested':
      return { tone: 'waiting', title: 'Waiting for your guardian', line: `We asked your linked parent${c.requested_at ? ` on ${whenLabel(c.requested_at)}` : ''}. They answer in their own Maple account.`, canAsk: false };
    default:
      return { tone: 'none', title: 'Consent not asked yet', line: 'Your linked parent or guardian gives it from their own Maple account.', canAsk: editable };
  }
}

export function adaptCandidateStep(app: CandidateStepInput): CandidateStepData {
  const editable = EDITABLE.has(app.status);
  const personal = part(PERSONAL, app.personal);
  return {
    applicationId: app.id,
    reference: app.reference,
    editable,
    form: {
      personal: { ...personal, full_name: personal.full_name || app.learner_name },
      academic: part(ACADEMIC, app.academic),
      guardian: part(GUARDIAN, app.guardian),
    },
    consent: consentCard(app.guardian_consent, editable),
  };
}

/** The fields, as `part.key`, that Continue still needs: empty required ones and an email that isn't an address. */
export function checkCandidate(form: CandidateForm): string[] {
  const out: string[] = [];
  for (const p of Object.keys(form) as FormPart[]) {
    for (const [k, v] of Object.entries(form[p])) {
      const key = `${p}.${k}`;
      if (!OPTIONAL.has(key) && !v.trim()) out.push(key);
    }
  }
  const email = form.guardian.email.trim();
  if (email && !EMAIL.test(email)) out.push('guardian.email');
  return out;
}

/** The PATCH body that saves the three parts. */
export function candidatePatch(form: CandidateForm): Record<FormPart, Record<string, string>> {
  const trim = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.trim()]));
  return { personal: trim(form.personal), academic: trim(form.academic), guardian: trim(form.guardian) };
}
