/**
 * The design sample's answers for the teacher application (/teachers/apply) and Maple Command's review
 * of it, so a sample build draws the form as the Dec 2026 references do without the Go API. Everything
 * here is sample data held in memory for the session; a real build talks to the API.
 */
import { EMPTY_ANSWERS, STEPS, stepDone } from '@/features/public/for-teachers/apply/application';
import type { components } from '@/lib/api/schema';

type ApiApplication = components['schemas']['TeacherApplication'];
type ApiDocument = ApiApplication['documents'][number];
type Answers = ApiApplication['answers'];

interface Who {
  user: number;
  fullName: string;
  email: string;
}

const SUBJECTS = ['Biology', 'Chemistry', 'Computer Studies', 'English Language', 'Geography', 'History', 'Kiswahili', 'Literature in English', 'Mathematics', 'Physics'];

/** The sample teacher's answers: steps 1 and 2 filled, as in the references. */
const SAMPLE_ANSWERS: Answers = {
  ...EMPTY_ANSWERS,
  phone: '772345678',
  country: 'UG',
  city: 'Kampala',
  birth_date: '1990-04-12',
  gender: 'male',
  bio: 'Passionate mathematics teacher with 6+ years of classroom experience preparing learners for UCE and UACE.',
  subjects: ['Mathematics', 'Physics'],
  curricula: ['uneb'],
  levels: ['lower_secondary', 'a_level'],
  modes: ['live', 'recorded'],
  languages: ['english'],
  experience: '6_10',
  occupation: 'classroom_teacher',
};

let state: { status: ApiApplication['status']; answers: Answers; documents: ApiDocument[]; submittedAt: string | null; reason: string } = {
  status: 'draft',
  answers: SAMPLE_ANSWERS,
  documents: [],
  submittedAt: null,
  reason: '',
};

/** Another teacher waiting for review, so the sample's review list isn't empty. */
const WAITING: ApiApplication = {
  user: 9101,
  full_name: 'Grace Nakato',
  email: 'grace.nakato@example.com',
  status: 'submitted',
  answers: { ...SAMPLE_ANSWERS, gender: 'female', subjects: ['Biology', 'Chemistry'], bio: 'Biology teacher who loves practical lessons.' },
  documents: [],
  photo_url: null,
  missing: [],
  submitted_at: '2026-12-03T09:30:00Z',
  decided_at: null,
  decline_reason: '',
};

/** What the sample says is still needed: one line for each step that isn't done (the sample has no photo). */
function missingOf(answers: Answers, documents: readonly ApiDocument[]): string[] {
  const filled = { ...EMPTY_ANSWERS, ...answers };
  return STEPS.filter((st) => st.key !== 'review' && !stepDone(st.key, filled, documents, false)).map((st) => `your ${st.title.toLowerCase()}`);
}

function mine(who: Who): ApiApplication {
  return {
    user: who.user,
    full_name: who.fullName,
    email: who.email,
    status: state.status,
    answers: state.answers,
    documents: state.documents,
    photo_url: null,
    missing: missingOf(state.answers, state.documents),
    submitted_at: state.submittedAt,
    decided_at: null,
    decline_reason: state.reason,
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function parse(body: BodyInit | null | undefined): Record<string, unknown> {
  try {
    return typeof body === 'string' ? (JSON.parse(body) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function uploaded(body: BodyInit | null | undefined, kind: string): ApiDocument {
  const file = body instanceof FormData ? body.get('file') : null;
  const id = `sample-${Date.now()}`;
  return {
    id,
    kind: kind as ApiDocument['kind'],
    file_name: file instanceof File ? file.name : 'document.pdf',
    content_type: 'application/pdf',
    size: file instanceof File ? file.size : 0,
    uploaded_at: new Date().toISOString(),
    url: `/api/v1/teacher-application/documents/${id}/file/`,
  };
}

function summary(a: ApiApplication) {
  const documents = Array.from(new Set(a.documents.map((d) => d.kind))).sort();
  return {
    user: a.user,
    full_name: a.full_name,
    email: a.email,
    status: a.status,
    subjects: a.answers.subjects ?? [],
    levels: a.answers.levels ?? [],
    country: a.answers.country ?? '',
    photo_url: a.photo_url,
    documents,
    submitted_at: a.submitted_at,
    decided_at: a.decided_at,
  };
}

/** The teacher's own application routes. */
function own(path: string, method: string, url: URL, body: BodyInit | null | undefined, who: Who): Response | null {
  if (path === '/api/v1/teacher-application/') {
    if (method === 'PUT') state = { ...state, answers: { ...EMPTY_ANSWERS, ...(parse(body).answers as Answers) }, status: state.status === 'declined' ? 'draft' : state.status };
    return json(mine(who));
  }
  if (path === '/api/v1/teacher-application/submit/') {
    state = { ...state, status: 'submitted', submittedAt: new Date().toISOString() };
    return json(mine(who));
  }
  if (path === '/api/v1/teacher-application/documents/' && method === 'POST') {
    const doc = uploaded(body, url.searchParams.get('kind') ?? 'other');
    state = { ...state, documents: [...state.documents, doc] };
    return json(doc, 201);
  }
  const removed = path.match(/^\/api\/v1\/teacher-application\/documents\/([^/]+)\/$/);
  if (removed && method === 'DELETE') {
    state = { ...state, documents: state.documents.filter((d) => d.id !== removed[1]) };
    return new Response(null, { status: 204 });
  }
  return null;
}

/** Maple Command's review routes. */
function review(path: string, url: URL, body: BodyInit | null | undefined, who: Who): Response | null {
  const all = [mine(who), WAITING];
  if (path === '/api/v1/teacher-applications/') {
    const status = url.searchParams.get('status') ?? 'submitted';
    const results = all.filter((a) => a.status === status).map(summary);
    return json({ count: results.length, results });
  }
  const one = path.match(/^\/api\/v1\/teacher-applications\/(\d+)\/(approve\/|decline\/)?$/);
  if (!one) return null;
  const found = all.find((a) => a.user === Number(one[1]));
  if (!found) return json({ detail: 'Not found.' }, 404);
  if (one[2] && found.user === who.user) {
    state = one[2] === 'approve/' ? { ...state, status: 'approved' } : { ...state, status: 'declined', reason: String(parse(body).reason ?? '') };
    return json(mine(who));
  }
  return json(found);
}

/** The request's body, whether it came in init or inside a Request (as the typed API client sends it). */
/** A request's body, whether it came in init or in a Request (as openapi-fetch sends it). */
export async function bodyOf(input: RequestInfo | URL, init?: RequestInit): Promise<BodyInit | null | undefined> {
  if (init?.body !== undefined) return init.body;
  if (typeof Request === 'undefined' || !(input instanceof Request)) return undefined;
  const type = input.headers.get('Content-Type') ?? '';
  if (type.includes('multipart/form-data')) return input.clone().formData().then((f) => f as unknown as BodyInit).catch(() => null);
  return input.clone().text().catch(() => null);
}

/** The sample's answer for a teacher application route, or null when the path isn't one. */
export async function teacherApplicationResponse(input: RequestInfo | URL, init: RequestInit | undefined, url: URL, method: string, who: Who): Promise<Response | null> {
  const path = url.pathname;
  if (path === '/api/v1/curriculum/subjects/') return json({ count: SUBJECTS.length, next: null, previous: null, results: SUBJECTS.map((name, i) => ({ id: i + 1, name })) });
  const mineRoute = path.startsWith('/api/v1/teacher-application/');
  const reviewRoute = path.startsWith('/api/v1/teacher-applications/');
  if (!mineRoute && !reviewRoute) return null;
  const body = await bodyOf(input, init);
  return mineRoute ? own(path, method, url, body, who) : review(path, url, body, who);
}
