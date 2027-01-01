/**
 * The School Network on the real API: turns listed schools, the learner's own saves and
 * applications into what the designed pages draw, and a filled-in form into the submit body.
 * A school without pictures, reviews or a known distance shows none rather than invented ones.
 */
import { type ApplicationForm, STEPS, type StepKey } from '@/features/learner/schools/applicationForm';
import { APPLY_CHOICES, NETWORK_COPY, type NetApply, type NetVacancy, recentYears, type SchoolCard, type SchoolNetworkData } from '@/features/learner/schools/networkData';
import { categoryCounts, type SchoolPrefs, type Stay } from '@/features/learner/schools/schoolNetwork';
import { apiLink } from '@/lib/api/api-url';
import type { components } from '@/lib/api/schema';
import { schoolDay } from '@/lib/format/dates';

type ApiSchool = components['schemas']['NetworkSchool'];
type Submission = components['schemas']['NetworkSubmission'];
type Status = components['schemas']['NetworkApplication']['status'];
type ApiDraft = components['schemas']['NetworkDraft'];
type ApiPrefs = components['schemas']['NetworkPrefs'];
type ApiPlan = components['schemas']['NetworkPlan'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MAX_TAGS = 4;

/** "2026-11-01" → "1 Nov 2026". */
export function formatDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const picture = (link: string | null, apiBase: string) => (link ? { uri: apiLink(link, apiBase) } : undefined);

/** A listed school as its card. apiBase turns Maple's picture links into addresses. */
export function toCard(s: ApiSchool, apiBase: string): SchoolCard {
  const pass = s.pass_rate;
  const a = s.admissions;
  const exam = s.exam_centre;
  return {
    id: String(s.id),
    name: s.name,
    town: s.town,
    district: s.district,
    km: s.km,
    rating: s.rating,
    reviews: s.reviews,
    photo: picture(s.photo, apiBase),
    crest: picture(s.crest, apiBase),
    curricula: s.curricula,
    levels: s.levels,
    stay: s.stay,
    mode: s.mode,
    programs: s.programs,
    blurb: s.blurb,
    passRate: pass?.rate ?? null,
    learners: s.learners,
    est: s.established,
    scholarships: s.scholarships,
    views: s.views ?? 0,
    added: schoolDay(s.listed_at),
    tags: s.tags.length ? s.tags : [...s.curricula, ...s.levels, s.mode === 'Physical' ? s.stay : s.mode].slice(0, MAX_TAGS),
    passLabel: pass ? `${pass.exam} Pass Rate` : 'Pass rate',
    passSource: pass ? `${pass.board} ${pass.exam} ${pass.year}, ${pass.source}` : 'Not published yet',
    facilities: s.facilities,
    admissions: {
      opens: a.opens ? formatDay(a.opens) : 'Open all year',
      deadline: a.deadline ? formatDay(a.deadline) : 'Rolling',
      feesUGX: a.fee_min_ugx != null && a.fee_max_ugx != null ? [a.fee_min_ugx, a.fee_max_ugx] : null,
      requirements: a.requirements,
    },
    exam: exam ? { boards: exam.boards, exams: exam.exams, external: exam.external, deadline: exam.register_by ? formatDay(exam.register_by) : null, feeUGX: exam.fee_ugx } : undefined,
    apply: { intake: s.apply.intake, feeUGX: s.apply.fee_ugx, programs: s.apply.programs, documents: s.apply.documents },
  };
}

const choices = (lists: readonly (readonly string[])[]) => [...new Set(lists.flat())].sort();

export interface NetworkInput {
  schools: readonly ApiSchool[];
  saved: readonly { school: number }[];
  /** The learner's applications, most recent first, each unsent one with the draft Maple keeps for them. */
  applications: readonly { school: number; status: Status; reference?: string; draft?: ApiDraft }[];
  /** What the learner chose to share for matching. */
  prefs: ApiPrefs;
  plans: readonly ApiPlan[];
  /** YYYY-MM-DD, for the form's year lists. */
  today: string;
  apiBase: string;
  hero?: number;
}

const STAY_CHOICES: readonly Stay[] = ['Day', 'Boarding', 'Day & Boarding'];

/** The learner's matching choices, with nothing chosen left out. */
export function prefsFrom(p: ApiPrefs): SchoolPrefs {
  const stay = STAY_CHOICES.find((x) => x === p.stay);
  const out: SchoolPrefs = {
    ...(p.district ? { district: p.district } : {}),
    ...(p.curriculum ? { curriculum: p.curriculum } : {}),
    ...(p.level ? { level: p.level } : {}),
    ...(stay ? { stay } : {}),
  };
  return p.subjects.length ? { ...out, subjects: p.subjects } : out;
}

/** The choices as Maple keeps them: anything not chosen is cleared. */
export function prefsBody(p: SchoolPrefs): ApiPrefs {
  return { district: p.district ?? null, curriculum: p.curriculum ?? null, level: p.level ?? null, stay: p.stay ?? null, subjects: [...(p.subjects ?? [])] };
}

/** The form's shared parts; each school's own form fills in the rest (formFor). */
const baseForm = (today: string): NetApply => ({ intake: null, feeUGX: null, programs: [], documents: [], requirements: [], ...APPLY_CHOICES, years: recentYears(today) });

/** Everything the designed pages need, from the API. */
export function networkData({ schools, saved, applications, prefs, plans, today, apiBase, hero }: NetworkInput): SchoolNetworkData {
  const cards = schools.map((s) => toCard(s, apiBase));
  const vacancies: NetVacancy[] = schools.flatMap((s) =>
    s.vacancies.map((v) => ({ id: String(v.id), schoolId: String(s.id), title: v.title, type: v.kind, closes: formatDay(v.closes_on), subjects: v.subjects })),
  );
  return {
    ...NETWORK_COPY,
    hero,
    schools: cards,
    categoryCounts: categoryCounts(cards),
    prefs: prefsFrom(prefs),
    districts: choices(cards.map((c) => [c.district])),
    curricula: choices(cards.map((c) => c.curricula)),
    levels: choices(cards.map((c) => c.levels)),
    saved: saved.map((x) => String(x.school)),
    applications: applications.map((x) => ({ schoolId: String(x.school), submitted: x.status !== 'started', reference: x.reference, status: x.status })),
    apply: { ...baseForm(today), ...draftOf(applications) },
    vacancies,
    // The design names the plans without "Maple".
    plans: plans.map((p) => ({ id: p.id, name: p.name.replace(/^Maple /, ''), from: false, priceUGX: p.price_term_ugx, popular: p.popular })),
  };
}

type Raw = Record<string, unknown>;
const record = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const STAYS: readonly Stay[] = ['Day', 'Boarding', 'Day & Boarding'];
const stay = (v: unknown): Stay | '' => STAYS.find((x) => x === v) ?? '';
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** A draft as Maple stored it, read field by field: anything not a string, list or switch is left blank. */
export function draftForm(raw: unknown): ApplicationForm {
  const f = record(raw);
  const g = record(f.guardian);
  const c = record(f.current);
  const a = record(f.academic);
  const docs = Object.entries(record(f.documents)).filter((e): e is [string, string] => typeof e[1] === 'string');
  return {
    applyingFor: str(f.applyingFor),
    first: str(f.first),
    middle: str(f.middle),
    last: str(f.last),
    dob: str(f.dob),
    gender: str(f.gender),
    nationality: str(f.nationality),
    guardian: { name: str(g.name), relationship: str(g.relationship), phone: str(g.phone), email: str(g.email), occupation: str(g.occupation), address: str(g.address) },
    current: { school: str(c.school), grade: str(c.grade), year: str(c.year) },
    academic: {
      stream: str(a.stream),
      subjects: strings(a.subjects),
      pleAggregate: str(a.pleAggregate),
      pleIndex: str(a.pleIndex),
      pleYear: str(a.pleYear),
      boarding: stay(a.boarding),
      needs: str(a.needs),
    },
    documents: Object.fromEntries(docs),
    consent: f.consent === true,
  };
}

const isStep = (s: string): s is StepKey => STEPS.some((x) => x.key === s);

/** The learner's newest unsent application with a draft, as the form's draft; nothing when there is none. */
function draftOf(applications: NetworkInput['applications']): Pick<NetApply, 'draft'> {
  const app = applications.find((x) => x.status === 'started' && x.draft);
  if (!app?.draft) return {};
  const step = isStep(app.draft.step) ? app.draft.step : 'applicant';
  return { draft: { schoolId: String(app.school), form: draftForm(app.draft.form), step } };
}

/** Trimmed values with empty ones left out. */
function filled<T extends Record<string, string | number | readonly string[]>>(o: T): Partial<T> {
  const entries = Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v] as const);
  return Object.fromEntries(entries.filter(([, v]) => (typeof v === 'string' ? v !== '' : Array.isArray(v) ? v.length > 0 : true))) as Partial<T>;
}

/** The submit body: only what the learner filled in, trimmed; empty optional fields are left out. Maple checks it again. */
export function toApplicationBody(f: ApplicationForm): Submission {
  const g = f.guardian;
  const a = f.academic;
  const current = filled({ school: f.current.school, grade: f.current.grade, year: f.current.year });
  const body: Submission = {
    consent: f.consent,
    applying_for: f.applyingFor.trim(),
    applicant: { first: f.first.trim(), last: f.last.trim(), dob: f.dob.trim(), gender: f.gender, nationality: f.nationality, ...filled({ middle: f.middle }) },
    guardian: { name: g.name.trim(), relationship: g.relationship, phone: g.phone.trim(), address: g.address.trim(), ...filled({ email: g.email, occupation: g.occupation }) },
    academic: {
      stream: a.stream,
      ple_aggregate: Number(a.pleAggregate),
      ple_index: a.pleIndex.trim(),
      ple_year: Number(a.pleYear),
      ...filled({ subjects: [...a.subjects], boarding: a.boarding, needs: a.needs }),
    },
    documents: Object.entries(f.documents).map(([id, file]) => ({ id, file })),
  };
  return Object.keys(current).length ? { ...body, current } : body;
}

/** What attaching a document needs: choosing a file, the application it goes on, and sending it there. */
export interface AttachSteps<F> {
  pick: () => Promise<F | null>;
  /** Starts the application, or finds the one already started. */
  start: (schoolId: number) => Promise<{ id: number }>;
  send: (application: number, docKey: string, file: F) => Promise<{ file: string }>;
}

/** Sends the file the learner chooses for one of a school's documents (D-22): the name Maple kept, or null if they cancelled. */
export async function attachDocument<F>(steps: AttachSteps<F>, schoolId: string, docKey: string): Promise<string | null> {
  const file = await steps.pick();
  if (!file) return null;
  const app = await steps.start(Number(schoolId));
  const kept = await steps.send(app.id, docKey, file);
  return kept.file;
}
