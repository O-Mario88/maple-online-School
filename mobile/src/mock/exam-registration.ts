/**
 * Sample for School Connect's national examination registration (Edwin's mockups 01 and 06–14, approved 19 Dec 2026):
 * Ruth Nakimuli, an independent learner, applying to sit UCE 2027 through Lakeview. The mockups' schools are drawn with
 * the School Network's own sample schools (mock/school-network.ts), so both pages tell the same story; the seeder
 * (api/cmd/seed-design/examregistration.go) stores all of it in the design database. Illustrative.
 */
import type { ExamHomeInput } from '@/features/learner/exams/examHome';

import { photos } from './photos';

const campus = photos.schoolNetwork.campus;

/** The verified exam centres the sample uses, by School Network slug, with the board's centre numbers and venues. */
const centres = [
  {
    slug: 'lakeview',
    centreNumber: 'U0421',
    capacity: 1200,
    venues: [
      { code: 'U0421', name: 'Lakeview International School', kind: 'main', hall: 'Assembly Hall', address: 'Plot 18, Lakeview Road, Nakasero, Kampala, Uganda', capacity: 1200 },
      { code: 'U0422', name: 'Lakeview Annex', kind: 'annex', hall: 'Main Hall', address: 'Plot 22, Annex Close, Nakasero, Kampala, Uganda', capacity: 1500 },
    ],
  },
  { slug: 'greenhill', centreNumber: 'U0387', capacity: 420, venues: [] },
  { slug: 'kigezi', centreNumber: 'U0394', capacity: 350, venues: [] },
] as const;

/** UCE 2027 for private candidates, as Maple keeps it: the board's fee (registration and examination) and the window. */
const requirement = {
  exam: 'UCE',
  year: 2027,
  category: 'private',
  opensOn: '2026-11-01',
  closesOn: '2027-02-28',
  boardFeeUGX: 220_000,
  centreChargeUGX: 20_000,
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

export const examRegistration = {
  /** The independent learner the pages belong to. */
  learner: { name: 'Ruth Nakimuli' },
  centres,
  requirement,
  home,
};
