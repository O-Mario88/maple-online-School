/**
 * Sample for the school's application review (Edwin's School Connect mockup 16, approved 19 Dec 2026): the external
 * candidates who sent their UCE 2027 applications to Lakeview. The mockup's first row, EX-27041, is still the
 * independent learner's draft on her own pages, so the queue opens at EX-27042, and its 24 include Asha Namutebi
 * (EX-27058), whose own page shows the same correction. The seeder (api/cmd/seed-design/examreview.go) stores each
 * candidate with a parent, documents and timeline; Asha is already stored. Illustrative.
 */
import type { ExamReviewInput } from '@/features/school/exams/review/examReview';

import { examRegistration } from './exam-registration';

type Application = ExamReviewInput['results'][number];

const { candidate, centreStep, documentsStep, requirement, subjectsStep } = examRegistration;

const DECLARED = 'Declared the information true and correct.';
const MINUTE_MS = 60_000;

interface Row {
  id: number;
  name: string;
  gender: 'female' | 'male';
  born: string;
  /** The parent who gave consent, and what they are to the candidate. */
  parent: string;
  relationship: 'mother' | 'father';
  /** East African Time, as the mockup lists it. */
  submitted: string;
  /** The board's code of the venue they chose. */
  venue: 'U0421' | 'U0422';
  /** The document to replace, and why; without it the application waits for its review. */
  correction?: { key: string; note: string; at: string; due: string };
}

const rows: readonly Row[] = [
  { id: 27042, name: 'Brian Mukasa', gender: 'male', born: '2010-05-19', parent: 'Peter Mukasa', relationship: 'father', submitted: '2026-12-14T11:03', venue: 'U0422' },
  { id: 27043, name: 'Shamim Nabulya', gender: 'female', born: '2010-09-02', parent: 'Zaina Nabulya', relationship: 'mother', submitted: '2026-12-14T11:17', venue: 'U0422' },
  {
    id: 27044,
    name: 'Ronald Okello',
    gender: 'male',
    born: '2009-11-27',
    parent: 'Charles Okello',
    relationship: 'father',
    submitted: '2026-12-13T16:40',
    venue: 'U0421',
    correction: { key: 'identity', note: 'The number on the ID card can’t be read. Send a clearer picture of the whole card.', at: '2026-12-16T10:12', due: '2027-01-15T17:00' },
  },
  { id: 27045, name: 'Patience Namagembe', gender: 'female', born: '2010-02-11', parent: 'Rose Namagembe', relationship: 'mother', submitted: '2026-12-14T12:06', venue: 'U0421' },
  { id: 27046, name: 'Ivan Ssemanda', gender: 'male', born: '2010-07-30', parent: 'Robert Ssemanda', relationship: 'father', submitted: '2026-12-14T12:19', venue: 'U0422' },
  { id: 27047, name: 'Stella Nankya', gender: 'female', born: '2010-12-08', parent: 'Betty Nankya', relationship: 'mother', submitted: '2026-12-14T12:37', venue: 'U0421' },
  { id: 27048, name: 'David Kuteesa', gender: 'male', born: '2009-10-14', parent: 'Fred Kuteesa', relationship: 'father', submitted: '2026-12-14T12:49', venue: 'U0422' },
  { id: 27049, name: 'Gloria Atuhaire', gender: 'female', born: '2010-04-21', parent: 'Agnes Atuhaire', relationship: 'mother', submitted: '2026-12-14T13:02', venue: 'U0421' },
  {
    id: 27050,
    name: 'Moses Byaruhanga',
    gender: 'male',
    born: '2010-01-05',
    parent: 'Joseph Byamukama',
    relationship: 'father',
    submitted: '2026-12-13T15:28',
    venue: 'U0422',
    correction: { key: 'report', note: 'The S.3 report card is missing its second page. Send both pages in one file.', at: '2026-12-16T10:31', due: '2027-01-15T17:00' },
  },
  { id: 27051, name: 'Joan Nakitende', gender: 'female', born: '2010-08-16', parent: 'Harriet Nakitende', relationship: 'mother', submitted: '2026-12-14T13:20', venue: 'U0421' },
  { id: 27052, name: 'Allan Ssekitoleko', gender: 'male', born: '2010-03-03', parent: 'Henry Ssekitoleko', relationship: 'father', submitted: '2026-12-14T13:41', venue: 'U0422' },
  { id: 27053, name: 'Rebecca Auma', gender: 'female', born: '2009-12-22', parent: 'Christine Auma', relationship: 'mother', submitted: '2026-12-14T13:55', venue: 'U0421' },
  { id: 27054, name: 'Denis Mugerwa', gender: 'male', born: '2010-06-09', parent: 'Paul Mugerwa', relationship: 'father', submitted: '2026-12-14T14:08', venue: 'U0422' },
  { id: 27055, name: 'Hadijah Nalwoga', gender: 'female', born: '2010-10-01', parent: 'Mariam Nalwoga', relationship: 'mother', submitted: '2026-12-14T14:26', venue: 'U0422' },
  { id: 27056, name: 'Samuel Otim', gender: 'male', born: '2010-02-25', parent: 'George Otim', relationship: 'father', submitted: '2026-12-14T14:43', venue: 'U0421' },
  { id: 27057, name: 'Phiona Kyomuhendo', gender: 'female', born: '2010-05-07', parent: 'Jane Kyomuhendo', relationship: 'mother', submitted: '2026-12-14T14:59', venue: 'U0421' },
  { id: 27059, name: 'Isaac Lwanga', gender: 'male', born: '2009-09-18', parent: 'Stephen Lwanga', relationship: 'father', submitted: '2026-12-15T09:12', venue: 'U0422' },
  { id: 27060, name: 'Mercy Chebet', gender: 'female', born: '2010-11-13', parent: 'Ruth Chebet', relationship: 'mother', submitted: '2026-12-15T09:36', venue: 'U0421' },
  { id: 27061, name: 'Julius Baguma', gender: 'male', born: '2010-04-02', parent: 'Edward Baguma', relationship: 'father', submitted: '2026-12-15T10:04', venue: 'U0422' },
  { id: 27062, name: 'Winnie Nakabugo', gender: 'female', born: '2010-07-24', parent: 'Sylvia Nakabugo', relationship: 'mother', submitted: '2026-12-15T10:27', venue: 'U0421' },
  { id: 27063, name: 'Emmanuel Tusiime', gender: 'male', born: '2010-01-30', parent: 'Patrick Tusiime', relationship: 'father', submitted: '2026-12-15T10:51', venue: 'U0422' },
  { id: 27064, name: 'Doreen Apio', gender: 'female', born: '2009-11-06', parent: 'Esther Apio', relationship: 'mother', submitted: '2026-12-15T11:15', venue: 'U0421' },
  { id: 27065, name: 'Fahad Ssali', gender: 'male', born: '2010-09-28', parent: 'Yusuf Ssali', relationship: 'father', submitted: '2026-12-15T11:40', venue: 'U0422' },
];

const FIRST_STARTED = new Date('2026-12-12T08:00+03:00').getTime();
const eat = (local: string) => new Date(`${local}+03:00`).toISOString();
const before = (iso: string, minutes: number) => new Date(new Date(iso).getTime() - minutes * MINUTE_MS).toISOString();

/** One candidate as the seeder stores them: their details, files and timeline. */
function stored(row: Row) {
  const at = eat(row.submitted);
  const slug = row.name.toLowerCase().replace(/\s+/g, '_');
  const started = new Date(FIRST_STARTED + (row.id - rows[0].id) * 11 * MINUTE_MS).toISOString();
  const { correction } = row;
  return {
    id: row.id,
    slug: 'lakeview',
    status: correction ? 'returned' : 'submitted',
    sitting: row.venue,
    correctionDueAt: correction ? eat(correction.due) : null,
    learner: { name: row.name },
    personal: { full_name: row.name, date_of_birth: row.born, gender: row.gender, nationality: 'Ugandan', id_type: 'national_id', id_number: `C${row.gender === 'male' ? 'M' : 'F'}${row.born.slice(2).replace(/-/g, '')}${row.id}K` },
    academic: candidate.academic,
    guardian: { name: row.parent, relationship: row.relationship, phone: `+256 704 ${String(row.id).slice(1, 4)} ${String(row.id).slice(2)}`, email: `${row.parent.toLowerCase().replace(/\s+/g, '.')}@example.com` },
    consent: { by: row.parent, at: before(at, 180), requestedAt: before(at, 300) },
    subjects: candidate.subjects,
    documents: candidate.documents.map((d, i) => ({
      ...d,
      fileName: d.fileName.replace('ruth_nakimuli', slug),
      at: before(at, 40 - i * 4),
      status: d.key === correction?.key ? ('rejected' as const) : ('pending' as const),
      note: d.key === correction?.key ? correction.note : '',
    })),
    events: [
      { from: null, to: 'draft', note: 'Application started.', at: started, by: 'learner' },
      { from: 'draft', to: 'submitted', note: DECLARED, at, by: 'learner' },
      ...(correction
        ? [
            { from: 'submitted', to: 'under_review', note: '', at: before(eat(correction.at), 9), by: 'school' },
            { from: 'under_review', to: 'returned', note: correction.note, at: eat(correction.at), by: 'school' },
          ]
        : []),
    ],
  };
}

const candidates = rows.map(stored);

/** The same candidate as the API answers the school. */
function application(c: (typeof candidates)[number], index: number): Application {
  const venue = centreStep.centre.venues.find((v) => v.code === c.sitting);
  const returned = c.status === 'returned';
  return {
    id: c.id,
    reference: `EX-${c.id}`,
    learner: index + 1,
    learner_name: c.learner.name,
    school: centreStep.centre.centre.school,
    school_name: centreStep.centre.centre.name,
    centre_number: centreStep.centre.centre.centre_number,
    sitting: venue ? { ...venue } : null,
    exam: requirement.exam,
    year: requirement.year,
    status: returned ? 'returned' : 'submitted',
    next_party: returned ? 'learner' : 'school',
    next_action: '',
    official: false,
    draft_step: 'review',
    personal: c.personal,
    academic: c.academic,
    subjects: [...c.subjects],
    guardian: c.guardian,
    guardian_consent: { status: 'approved', by: c.consent.by, at: c.consent.at, requested_at: c.consent.requestedAt },
    school_note: returned ? c.events[c.events.length - 1].note : '',
    requirement: { ...documentsStep.requirement, category: requirement.category, registration_closes_on: requirement.closesOn, exams_start_on: requirement.examsStartOn },
    fees: centreStep.application.fees,
    documents: c.documents.map((d, i) => ({ id: c.id * 10 + i, key: d.key, file_name: d.fileName, mime_type: 'image/jpeg', size_bytes: d.size, status: d.status, note: d.note, at: d.at })),
    missing_documents: [],
    correction_due_at: c.correctionDueAt,
    submitted_at: c.events[1].at,
    updated_at: c.events[c.events.length - 1].at,
  };
}

const PAGE = 10;

const queue: ExamReviewInput = {
  exams: [
    { code: 'UCE', name: 'Uganda Certificate of Education', board: 'UNEB', years: [2027] },
    { code: 'UACE', name: 'Uganda Advanced Certificate of Education', board: 'UNEB', years: [] },
  ],
  exam: requirement.exam,
  year: requirement.year,
  subjects: [...subjectsStep.core, ...subjectsStep.electives].map(({ code, name }) => ({ code, name })),
  places: { capacity: 1200, taken: 10, open_visits: 81 },
  // Asha Namutebi's application is the twenty-fourth.
  count: candidates.length + 1,
  page: 1,
  page_size: PAGE,
  results: candidates.slice(0, PAGE).map(application),
};

export const examReview = { candidates, queue };
