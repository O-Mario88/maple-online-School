/**
 * A teacher's application to teach on Maple (Dec 2026 references): five steps, kept as a draft by the API
 * (GET/PUT /api/v1/teacher-application/) until the teacher submits it. The answers' choices are keys the
 * API checks; this file gives them their labels. Nothing here is stored on the device.
 */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

type ApiApplication = components['schemas']['TeacherApplication'];
type ApiAnswers = components['schemas']['TeacherApplicationAnswers'];
type Given<T> = Exclude<T, undefined>;

export type Status = ApiApplication['status'];
export type DocumentKind = components['schemas']['TeacherApplicationDocument']['kind'];
export type Education = Given<ApiAnswers['education']>[number];
export type Certificate = Given<ApiAnswers['certificates']>[number];
export type Work = Given<ApiAnswers['work']>[number];
export type Curriculum = Given<ApiAnswers['curricula']>[number];
export type Level = Given<ApiAnswers['levels']>[number];
export type Mode = Given<ApiAnswers['modes']>[number];
export type Language = Given<ApiAnswers['languages']>[number];

export interface Answers {
  dial_code: string;
  phone: string;
  country: string;
  city: string;
  birth_date: string;
  gender: Given<ApiAnswers['gender']>;
  bio: string;
  subjects: string[];
  curricula: Curriculum[];
  levels: Level[];
  modes: Mode[];
  languages: Language[];
  other_language: string;
  experience: Given<ApiAnswers['experience']>;
  occupation: Given<ApiAnswers['occupation']>;
  education: Education[];
  certificates: Certificate[];
  work: Work[];
}

export const EMPTY_ANSWERS: Answers = {
  dial_code: '+256',
  phone: '',
  country: '',
  city: '',
  birth_date: '',
  gender: '',
  bio: '',
  subjects: [],
  curricula: [],
  levels: [],
  modes: [],
  languages: [],
  other_language: '',
  experience: '',
  occupation: '',
  education: [],
  certificates: [],
  work: [],
};

export const BLANK_EDUCATION: Education = { level: '', title: '', institution: '', year: 0 };
export const BLANK_CERTIFICATE: Certificate = { name: '', year: 0 };
export const BLANK_WORK: Work = { institution: '', role: '', from: 0, to: 0 };
export const BIO_LIMIT = 300;
export const MAX_ROWS = 8;

export interface ApplicationDocument {
  id: string;
  kind: DocumentKind;
  fileName: string;
  size: number;
  /** A signed link that opens the document for a few minutes. */
  url: string;
}

export interface Application {
  status: Status;
  fullName: string;
  email: string;
  answers: Answers;
  documents: ApplicationDocument[];
  photo: Picture | null;
  /** What the API says is still needed before the application can be submitted. */
  missing: string[];
  submittedAt: string | null;
  declineReason: string;
}

/** The application from the API: unanswered answers filled in, and its links opened from base (the API's address). */
export function applicationFromApi(api: ApiApplication, base: string): Application {
  const given = Object.fromEntries(Object.entries(api.answers).filter(([, v]) => v !== undefined && v !== null));
  return {
    status: api.status,
    fullName: api.full_name,
    email: api.email,
    answers: { ...EMPTY_ANSWERS, ...given },
    documents: api.documents.map((d) => ({ id: d.id, kind: d.kind, fileName: d.file_name, size: d.size, url: `${base}${d.url}` })),
    photo: api.photo_url ? { uri: `${base}${api.photo_url}` } : null,
    missing: api.missing,
    submittedAt: api.submitted_at,
    declineReason: api.decline_reason,
  };
}

/** The teacher changes their application only while it is a draft, or after Maple declined it. */
export function canEdit(status: Status): boolean {
  return status === 'draft' || status === 'declined';
}

export type StepKey = 'personal' | 'profile' | 'qualifications' | 'verification' | 'review';

export const STEPS: readonly { key: StepKey; title: string; sub: string; icon: IconName }[] = [
  { key: 'personal', title: 'Personal Details', sub: 'Your basic information', icon: 'person' },
  { key: 'profile', title: 'Teaching Profile', sub: 'Your teaching details', icon: 'book' },
  { key: 'qualifications', title: 'Qualifications', sub: 'Education and experience', icon: 'cap' },
  { key: 'verification', title: 'Verification', sub: 'Identity and credentials', icon: 'shield' },
  { key: 'review', title: 'Review & Submit', sub: 'Confirm and submit', icon: 'clipboard' },
];

const has = (docs: readonly { kind: string }[], kind: DocumentKind) => docs.some((d) => d.kind === kind);
const filled = (s: string) => s.trim() !== '';

/**
 * Whether a step has everything it asks for, so its circle shows a tick. The API decides when the whole
 * application is ready (its missing list); this only marks the steps.
 */
export function stepDone(step: StepKey, a: Answers, docs: readonly { kind: string }[], photo: boolean): boolean {
  switch (step) {
    case 'personal':
      return [a.dial_code, a.phone, a.country, a.city, a.birth_date, a.gender].every(filled);
    case 'profile':
      return (
        photo &&
        filled(a.bio) &&
        [a.subjects, a.curricula, a.levels, a.modes, a.languages].every((l) => l.length > 0) &&
        (!a.languages.includes('other') || filled(a.other_language)) &&
        filled(a.experience) &&
        filled(a.occupation)
      );
    case 'qualifications':
      return (
        a.education.length > 0 &&
        a.education.every((e) => filled(e.level) && filled(e.title) && filled(e.institution) && e.year > 0) &&
        a.certificates.every((c) => filled(c.name)) &&
        a.work.length > 0 &&
        a.work.every((w) => filled(w.institution) && filled(w.role) && w.from > 0) &&
        has(docs, 'academic')
      );
    case 'verification':
      return has(docs, 'government_id') && has(docs, 'academic');
    case 'review':
      return false;
  }
}

/** The list with key added, or taken out if it was there; the list given is left as it was. */
export function toggle<K extends string>(list: readonly K[], key: K): K[] {
  return list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
}

export function addRow<T>(rows: readonly T[], blank: T): T[] {
  return [...rows, blank];
}

export function setRow<T>(rows: readonly T[], index: number, patch: Partial<T>): T[] {
  return rows.map((r, i) => (i === index ? { ...r, ...patch } : r));
}

export function removeRow<T>(rows: readonly T[], index: number): T[] {
  return rows.filter((_, i) => i !== index);
}

/** A subject without the level a board names it by: Principal and Core Mathematics are Mathematics (the API's subject_family). */
const BY_LEVEL = /^(core|essential|principal|subsidiary)\s+/i;
const plainName = (name: string) => name.trim().replace(BY_LEVEL, '');

/**
 * The curriculum's subjects a tutor chooses from: one name for a subject the boards name by level, since a tutor of
 * Principal Mathematics is offered wherever Mathematics is asked for.
 */
export function tutorSubjects(all: readonly string[]): string[] {
  const listed = new Set(all.map((s) => s.toLowerCase()));
  return [...new Set(all.map((s) => (listed.has(plainName(s).toLowerCase()) ? plainName(s) : s)))].sort((a, b) => a.localeCompare(b));
}

/** The subjects whose name contains the query (typed with or without a level), without those already chosen. */
export function matchingSubjects(all: readonly string[], query: string, chosen: readonly string[]): string[] {
  const typed = query.trim().toLowerCase();
  const plain = plainName(typed);
  return all.filter((s) => !chosen.includes(s) && (s.toLowerCase().includes(typed) || s.toLowerCase().includes(plain)));
}

export interface Choice<K extends string = string> {
  key: K;
  label: string;
}

export const GENDERS: readonly Choice<Exclude<Answers['gender'], ''>>[] = [
  { key: 'male', label: 'Male' },
  { key: 'female', label: 'Female' },
  { key: 'unsaid', label: 'Prefer not to say' },
];

export const CURRICULA: readonly Choice<Curriculum>[] = [
  { key: 'uneb', label: 'UNEB' },
  { key: 'kcse', label: 'KCSE' },
  { key: 'waec', label: 'WAEC' },
  { key: 'igcse', label: 'IGCSE' },
  { key: 'ib', label: 'IB' },
  { key: 'common_core', label: 'Common Core' },
];

export const LEVELS: readonly Choice<Level>[] = [
  { key: 'primary', label: 'Primary (P4–P7)' },
  { key: 'lower_secondary', label: 'Lower Secondary (S1–S4)' },
  { key: 'upper_secondary', label: 'Upper Secondary (S5–S6)' },
  { key: 'a_level', label: 'A-Level' },
  { key: 'adult', label: 'Adult / Continuing Education' },
];

export const MODES: readonly (Choice<Mode> & { sub: string; icon: IconName })[] = [
  { key: 'live', label: 'Live Classes', sub: 'Teach real-time lessons', icon: 'screen' },
  { key: 'recorded', label: 'Recorded Lessons', sub: 'Create and sell lessons', icon: 'play' },
  { key: 'tutoring', label: 'Tutoring', sub: '1-on-1 or small groups', icon: 'people' },
];

export const LANGUAGES: readonly Choice<Language>[] = [
  { key: 'english', label: 'English' },
  { key: 'kiswahili', label: 'Kiswahili' },
  { key: 'luganda', label: 'Luganda' },
  { key: 'other', label: 'Other' },
];

export const EXPERIENCE: readonly Choice<Exclude<Answers['experience'], ''>>[] = [
  { key: 'under_1', label: 'Less than a year' },
  { key: '1_2', label: '1–2 years' },
  { key: '3_5', label: '3–5 years' },
  { key: '6_10', label: '6–10 years' },
  { key: 'over_10', label: 'More than 10 years' },
];

export const OCCUPATIONS: readonly Choice<Exclude<Answers['occupation'], ''>>[] = [
  { key: 'classroom_teacher', label: 'Classroom teacher' },
  { key: 'private_tutor', label: 'Private tutor' },
  { key: 'lecturer', label: 'Lecturer' },
  { key: 'school_leader', label: 'School leader' },
  { key: 'subject_expert', label: 'Subject expert' },
  { key: 'other', label: 'Other' },
];

export const DEGREES: readonly Choice<Exclude<Education['level'], ''>>[] = [
  { key: 'certificate', label: 'Certificate' },
  { key: 'diploma', label: 'Diploma' },
  { key: 'bachelors', label: "Bachelor's degree" },
  { key: 'postgraduate_diploma', label: 'Postgraduate diploma' },
  { key: 'masters', label: "Master's degree" },
  { key: 'doctorate', label: 'Doctorate' },
];

/** The countries the form offers, with their dialling codes; the API keeps the two-letter code. */
export const COUNTRIES: readonly { code: string; name: string; dial: string }[] = [
  { code: 'UG', name: 'Uganda', dial: '+256' },
  { code: 'KE', name: 'Kenya', dial: '+254' },
  { code: 'TZ', name: 'Tanzania', dial: '+255' },
  { code: 'RW', name: 'Rwanda', dial: '+250' },
  { code: 'BI', name: 'Burundi', dial: '+257' },
  { code: 'SS', name: 'South Sudan', dial: '+211' },
  { code: 'CD', name: 'DR Congo', dial: '+243' },
  { code: 'ET', name: 'Ethiopia', dial: '+251' },
  { code: 'NG', name: 'Nigeria', dial: '+234' },
  { code: 'GH', name: 'Ghana', dial: '+233' },
  { code: 'ZA', name: 'South Africa', dial: '+27' },
  { code: 'ZM', name: 'Zambia', dial: '+260' },
  { code: 'MW', name: 'Malawi', dial: '+265' },
  { code: 'ZW', name: 'Zimbabwe', dial: '+263' },
  { code: 'GB', name: 'United Kingdom', dial: '+44' },
  { code: 'US', name: 'United States', dial: '+1' },
];

/** The label of key among the choices, or the key itself when it isn't one. */
export function labelOf(choices: readonly Choice[], key: string): string {
  return choices.find((c) => c.key === key)?.label ?? key;
}

export function labelsOf(choices: readonly Choice[], keys: readonly string[]): string {
  return keys.map((k) => labelOf(choices, k)).join(', ');
}

export function countryName(code: string): string {
  return COUNTRIES.find((c) => c.code === code)?.name ?? code;
}
