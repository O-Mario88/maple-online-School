/**
 * Sample for School Connect's national examination registration (Edwin's mockups 01 and 06–14, approved 19 Dec 2026):
 * Ruth Nakimuli, an independent learner, applying to sit UCE 2027 through Lakeview. The mockups' schools are drawn with
 * the School Network's own sample schools (mock/school-network.ts), so both pages tell the same story; the seeder
 * (api/cmd/seed-design/examregistration.go) stores all of it in the design database. Illustrative.
 */
import type { CandidateStepInput } from '@/features/learner/exams/apply/candidateStep';
import type { CentreStepInput } from '@/features/learner/exams/apply/centreStep';
import type { ExamSubject, SubjectsStepInput } from '@/features/learner/exams/apply/subjectsStep';
import type { ExamHomeInput } from '@/features/learner/exams/examHome';

import { photos } from './photos';

const campus = photos.schoolNetwork.campus;

/** The verified exam centres the sample uses, by School Network slug, with the board's centre numbers and venues. */
const centres = [
  {
    slug: 'lakeview',
    centreNumber: 'U0421',
    capacity: 1200,
    /** The practicals Lakeview runs for the sitting, by curriculum subject code. */
    practicals: ['BIO', 'CHE', 'PHY', 'ICT'],
    venues: [
      { code: 'U0421', name: 'Lakeview International School', kind: 'main', hall: 'Assembly Hall', address: 'Plot 18, Lakeview Road, Nakasero, Kampala, Uganda', capacity: 1200, lat: 0.3239, lng: 32.5796 },
      { code: 'U0422', name: 'Lakeview Annex', kind: 'annex', hall: 'Main Hall', address: 'Plot 22, Annex Close, Nakasero, Kampala, Uganda', capacity: 1500, lat: 0.3221, lng: 32.5848 },
    ],
  },
  { slug: 'greenhill', centreNumber: 'U0387', capacity: 420, practicals: ['BIO', 'CHE', 'PHY'], venues: [] },
  { slug: 'kigezi', centreNumber: 'U0394', capacity: 350, practicals: ['BIO', 'CHE', 'PHY'], venues: [] },
] as const;

/** UCE 2027 for private candidates, as Maple keeps it: the board's fee, of which its registration fee, and the window. */
const requirement = {
  exam: 'UCE',
  year: 2027,
  category: 'private',
  opensOn: '2026-11-01',
  closesOn: '2027-02-28',
  boardFeeUGX: 220_000,
  registrationFeeUGX: 50_000,
  centreChargeUGX: 20_000,
  /** The sitting's subjects with a practical paper, by curriculum subject code. */
  practicalSubjects: ['BIO', 'CHE', 'PHY', 'ICT'],
} as const;

const home: ExamHomeInput = {
  exams: [
    { code: 'PLE', name: 'Primary Leaving Examination', board: 'UNEB', country: 'Uganda', level: 'primary', years: [] },
    { code: 'UCE', name: 'Uganda Certificate of Education', board: 'UNEB', country: 'Uganda', level: 'o_level', years: [2027] },
    { code: 'UACE', name: 'Uganda Advanced Certificate of Education', board: 'UNEB', country: 'Uganda', level: 'a_level', years: [] },
  ],
  application: {
    id: 27041,
    reference: 'EX-27041',
    exam: 'UCE',
    year: 2027,
    status: 'draft',
    step: 'apply',
    draft_step: 'candidate',
    school: { id: 1, slug: 'lakeview', name: 'Lakeview International School', place: 'Kampala, Uganda', centre_number: 'U0421', photo: campus.lakeview },
    sitting: { id: 2, code: 'U0422', name: 'Lakeview Annex', hall: 'Main Hall', address: 'Plot 22, Annex Close, Nakasero, Kampala, Uganda', capacity: 1500 },
  },
  step: 'apply',
  saved: [
    { id: 1, slug: 'lakeview', name: 'Lakeview International School', place: 'Kampala, Uganda', centre_number: 'U0421', photo: campus.lakeview },
    { id: 3, slug: 'greenhill', name: 'Greenhill Academy', place: 'Jinja, Uganda', centre_number: 'U0387', photo: campus.greenhill },
    { id: 4, slug: 'kigezi', name: 'Kigezi Hills College', place: 'Kabale, Uganda', centre_number: 'U0394', photo: campus.kigezi },
  ],
};

const lakeview = centres[0];

/** The application's Centre step (mockup 06): Lakeview registers her; she sits at its annex. */
const centreStep: CentreStepInput = {
  application: {
    id: 27041,
    reference: 'EX-27041',
    status: 'draft',
    sitting: { id: 2 },
    fees: {
      board_fee_ugx: requirement.boardFeeUGX,
      registration_fee_ugx: requirement.registrationFeeUGX,
      examination_fee_ugx: requirement.boardFeeUGX - requirement.registrationFeeUGX,
      centre_charge_ugx: requirement.centreChargeUGX,
      total_ugx: requirement.boardFeeUGX + requirement.centreChargeUGX,
    },
  },
  centre: {
    centre: {
      school: 1,
      name: 'Lakeview International School',
      centre_number: lakeview.centreNumber,
      capacity: lakeview.capacity,
      places_left: 1163,
      exam: 'UCE',
      exam_name: 'Uganda Certificate of Education',
      board: 'UNEB',
      board_name: 'Uganda National Examinations Board',
      country: 'Uganda',
      year: 2027,
    },
    venues: lakeview.venues.map((v, i) => ({ ...v, id: i + 1 })),
  },
  offers: home.exams,
};

/**
 * The details she typed on the Candidate step (mockup 07), and her mother's consent from her own Maple account. The
 * seeder stores her mother as a parent linked to her, and the consent as given by that account.
 */
const candidate = {
  personal: { full_name: 'Ruth Nakimuli', date_of_birth: '2011-03-14', gender: 'female', nationality: 'Ugandan', id_type: 'national_id', id_number: 'CF11031000452A' },
  academic: {
    current_school: 'Maple Online School (independent)',
    class: 'S4',
    enrolled_from: '2025-02',
    enrolled_to: '',
    previous_school: 'Greenhill Academy',
    completed_level: 'Lower Secondary (S.3)',
    completed_year: '2025',
    completed_result: 'Outstanding',
  },
  guardian: { name: 'Grace Nakimuli', relationship: 'mother', phone: '+256 701 234 567', email: 'grace.nakimuli@example.com' },
  consent: { by: 'Grace Nakimuli', at: '2026-12-10T06:24:00Z', requestedAt: '2026-12-09T15:10:00Z' },
  /** Her subjects (mockup 08): UCE's seven compulsory subjects and two electives. */
  subjects: ['ENG', 'MATH', 'BIO', 'CHE', 'PHY', 'GEO', 'HPE', 'ICT', 'ENT'],
} as const;

const candidateStep: CandidateStepInput = {
  id: 27041,
  reference: 'EX-27041',
  status: 'draft',
  learner_name: 'Ruth Nakimuli',
  personal: candidate.personal,
  academic: candidate.academic,
  guardian: candidate.guardian,
  guardian_consent: { status: 'approved', by: candidate.consent.by, at: candidate.consent.at, requested_at: candidate.consent.requestedAt },
};

/** A subject as the Subjects step lists it, with its practical where the sitting has one and Lakeview runs it. */
function subject([code, name]: readonly [string, string], group = ''): ExamSubject {
  const needs = (requirement.practicalSubjects as readonly string[]).includes(code);
  const runs = (lakeview.practicals as readonly string[]).includes(code);
  return { code, name, group, practical: needs ? (runs ? 'available' : 'unavailable') : '' };
}

const PRACTICAL_GROUP = 'Practical (pre-vocational)';

/** The Subjects step (mockup 08): S4's subjects as the curriculum keeps them, in the order the API lists them. */
const subjectsStep: SubjectsStepInput = {
  application: 27041,
  reference: 'EX-27041',
  exam: 'UCE',
  exam_name: 'Uganda Certificate of Education',
  year: 2027,
  candidate_category: 'private',
  class_name: 'S4',
  editable: true,
  history: { level: candidate.academic.completed_level, year: candidate.academic.completed_year, result: candidate.academic.completed_result },
  core: (
    [
      ['BIO', 'Biology'],
      ['CHE', 'Chemistry'],
      ['ENG', 'English'],
      ['GEO', 'Geography'],
      ['HPE', 'History and Political Education'],
      ['MATH', 'Mathematics'],
      ['PHY', 'Physics'],
    ] as const
  ).map((x) => subject(x)),
  electives: [
    subject(['AGR', 'Agriculture'], PRACTICAL_GROUP),
    subject(['ARA', 'Arabic'], 'Languages'),
    subject(['ART', 'Art and Design'], PRACTICAL_GROUP),
    subject(['CHI', 'Chinese'], 'Languages'),
    subject(['ENT', 'Entrepreneurship'], PRACTICAL_GROUP),
    subject(['FRE', 'French'], 'Languages'),
    subject(['GER', 'German'], 'Languages'),
    subject(['ICT', 'Information and Communication Technology'], PRACTICAL_GROUP),
    subject(['KIS', 'Kiswahili'], 'Languages'),
    subject(['LAT', 'Latin'], 'Languages'),
    subject(['LIT', 'Literature in English'], 'Languages'),
    subject(['LL', 'Local Language'], 'Languages'),
    subject(['NFT', 'Nutrition and Food Technology'], PRACTICAL_GROUP),
    subject(['PA', 'Performing Arts'], PRACTICAL_GROUP),
    subject(['PE', 'Physical Education'], PRACTICAL_GROUP),
    subject(['RE', 'Religious Education'], 'Religious Education'),
    subject(['TD', 'Technology and Design'], PRACTICAL_GROUP),
  ],
  min_electives: 1,
  max_electives: 2,
  chosen: [...candidate.subjects],
  problem: '',
};

export const examRegistration = {
  /** The independent learner the pages belong to. */
  learner: { name: 'Ruth Nakimuli' },
  centres,
  requirement,
  home,
  centreStep,
  candidate,
  candidateStep,
  subjectsStep,
};
