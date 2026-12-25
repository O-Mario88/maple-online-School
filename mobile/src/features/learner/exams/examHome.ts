/**
 * The National exam registration page (Edwin's School Connect mockup 01, approved 19 Dec 2026): what the page draws,
 * and how the Go API's answer (GET /api/v1/national-exams/home/) becomes it. The design build draws the sample
 * (mock/exam-registration.ts) through the same shape.
 */
import type { components } from '@/lib/api/schema';

export type ExamHomeApi = components['schemas']['ExamRegistrationHome'];
type ApiSchool = components['schemas']['ExamSchoolCard'];
/** A school card with its photo as a link (API) or a bundled file (design sample). */
type InputSchool = Omit<ApiSchool, 'photo'> & { photo: string | number | null };

/** The page's data as the API answers it, or as the design sample holds it (photos bundled). */
export type ExamHomeInput = Omit<ExamHomeApi, 'saved' | 'application'> & {
  saved: InputSchool[];
  application: (Omit<NonNullable<ExamHomeApi['application']>, 'school'> & { school: InputSchool }) | null;
};

/** A photo: a bundled file in design builds, a link from the API in real ones. */
export type Pic = number | { uri: string };

export type StepKey = 'choose' | 'apply' | 'visit' | 'confirm';
export type StepState = 'done' | 'current' | 'next';
export type PillTone = 'amber' | 'blue' | 'green' | 'red' | 'slate';

export interface ExamHomeExam {
  readonly code: string;
  readonly name: string;
  readonly board: string;
  readonly country: string;
  readonly years: readonly number[];
}

export interface ExamHomeSchool {
  readonly id: number;
  readonly slug: string;
  readonly name: string;
  readonly place: string;
  /** "UNEB centre no. U0421", or empty until Maple records the number. */
  readonly centre: string;
  readonly photo?: Pic;
}

export interface ExamHomeApplication {
  readonly id: number;
  readonly reference: string;
  readonly status: string;
  readonly tone: PillTone;
  readonly school: string;
  readonly centre: string;
  /** "Lakeview Annex (U0422)", or empty until the learner chooses where they sit. */
  readonly sitting: string;
  readonly hall: string;
  readonly action: string;
}

export interface ExamHomeChoice {
  readonly country: string;
  readonly board: string;
  readonly exam: string;
  readonly year: number | undefined;
}

export interface ExamHomeStep {
  readonly key: StepKey;
  readonly label: string;
  readonly state: StepState;
}

export interface ExamHomeData {
  readonly countries: readonly string[];
  readonly exams: readonly ExamHomeExam[];
  readonly choice: ExamHomeChoice;
  readonly application?: ExamHomeApplication;
  readonly steps: readonly ExamHomeStep[];
  readonly saved: readonly ExamHomeSchool[];
  readonly yearsFor: (exam: string) => readonly number[];
}

const STEPS: readonly { key: StepKey; label: string }[] = [
  { key: 'choose', label: 'Choose centre' },
  { key: 'apply', label: 'Apply to school' },
  { key: 'visit', label: 'Visit in person' },
  { key: 'confirm', label: 'Await official confirmation' },
];

const STATUS: Readonly<Record<string, { label: string; tone: PillTone }>> = {
  draft: { label: 'Draft', tone: 'amber' },
  submitted: { label: 'Submitted', tone: 'blue' },
  under_review: { label: 'Under review', tone: 'blue' },
  info_required: { label: 'Information needed', tone: 'amber' },
  returned: { label: 'Returned for correction', tone: 'amber' },
  waitlisted: { label: 'Waitlisted', tone: 'slate' },
  accepted: { label: 'Accepted', tone: 'green' },
  appointment_scheduled: { label: 'Visit booked', tone: 'green' },
  verification_completed: { label: 'Verified in person', tone: 'green' },
  appointment_missed: { label: 'Visit missed', tone: 'red' },
  official_pending: { label: 'Awaiting the board', tone: 'blue' },
  official_confirmed: { label: 'Officially registered', tone: 'green' },
};

/** The learner can still change it, so the page invites them to carry on. */
const CONTINUE = new Set(['draft', 'info_required', 'returned']);

const centreLabel = (board: string, number: string): string => (number ? `${board} centre no. ${number}` : '');

/** The steps before the application's, done; its own, current; the rest to come. */
export function journey(step: StepKey): readonly ExamHomeStep[] {
  const at = STEPS.findIndex((s) => s.key === step);
  return STEPS.map((s, i) => ({ ...s, state: i < at ? 'done' : i === at ? 'current' : 'next' }));
}

/** A bundled image as it is; a full address as it is; a path the API serves (/api/v1/site/assets/…) on the API. */
export function picture(p: string | number | null, apiUrl: string): Pic | undefined {
  if (!p) return undefined;
  // A bundled image is a number on a phone and an object on the web.
  if (typeof p !== 'string') return p;
  if (/^https?:\/\//i.test(p) || !p.startsWith('/')) return { uri: p };
  return { uri: `${apiUrl.replace(/\/+$/, '')}${p}` };
}

const isStep = (v: string): v is StepKey => STEPS.some((s) => s.key === v);

function adaptApplication(app: NonNullable<ExamHomeInput['application']>, board: string): ExamHomeApplication {
  const status = STATUS[app.status] ?? { label: app.status, tone: 'slate' as const };
  return {
    id: app.id,
    reference: app.reference,
    status: status.label,
    tone: status.tone,
    school: app.school.name,
    centre: centreLabel(board, app.school.centre_number),
    sitting: app.sitting ? `${app.sitting.name} (${app.sitting.code})` : '',
    hall: app.sitting?.hall ?? '',
    action: CONTINUE.has(app.status) ? 'Continue application' : 'View application',
  };
}

export function adaptExamHome(api: ExamHomeInput, apiUrl = ''): ExamHomeData {
  // Only sittings Maple has verified requirements for can be chosen.
  const exams: ExamHomeExam[] = api.exams
    .filter((e) => e.years.length > 0)
    .map((e) => ({ code: e.code, name: e.name, board: e.board, country: e.country, years: e.years }));
  const app = api.application ?? undefined;
  const chosen = exams.find((e) => e.code === app?.exam) ?? exams[0];
  const board = (app && api.exams.find((e) => e.code === app.exam)?.board) ?? chosen?.board ?? 'UNEB';
  return {
    countries: [...new Set(exams.map((e) => e.country))],
    exams,
    choice: { country: chosen?.country ?? 'Uganda', board, exam: chosen?.code ?? '', year: app?.year ?? chosen?.years[0] },
    application: app ? adaptApplication(app, board) : undefined,
    steps: journey(isStep(api.step) ? api.step : 'choose'),
    saved: api.saved.map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      place: s.place,
      centre: centreLabel(board, s.centre_number),
      photo: picture(s.photo, apiUrl),
    })),
    yearsFor: (code) => exams.find((e) => e.code === code)?.years ?? [],
  };
}
