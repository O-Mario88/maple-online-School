/**
 * Sample for School Connect's national examination registration (Edwin's mockups 01 and 06–14, approved 19 Dec 2026):
 * Ruth Nakimuli, an independent learner, applying to sit UCE 2027 through Lakeview. The mockups' schools are drawn with
 * the School Network's own sample schools (mock/school-network.ts), so both pages tell the same story; the seeder
 * (api/cmd/seed-design/examregistration.go) stores all of it in the design database. Illustrative.
 */
import type { CandidateStepInput } from '@/features/learner/exams/apply/candidateStep';
import type { CentreStepInput } from '@/features/learner/exams/apply/centreStep';
import type { DocumentsStepInput } from '@/features/learner/exams/apply/documentsStep';
import type { ReviewStepInput } from '@/features/learner/exams/apply/reviewStep';
import type { ExamSubject, SubjectsStepInput } from '@/features/learner/exams/apply/subjectsStep';
import type { CentresInput } from '@/features/learner/exams/centres/centres';
import type { CompareInput } from '@/features/learner/exams/centres/compare';
import type { DirectoryInput } from '@/features/learner/exams/directory/directory';
import type { ProfileInput } from '@/features/learner/exams/profile/profile';
import type { MyApplicationsInput } from '@/features/learner/applications/myApplications';
import type { VisitInput } from '@/features/learner/exams/visit/visit';
import type { ConfirmedInput } from '@/features/learner/exams/confirmed/confirmed';
import type { ExamHomeInput } from '@/features/learner/exams/examHome';

import { photos } from './photos';
import { schoolNetwork } from './school-network';
import { schoolProspectus } from './school-prospectus';

const campus = photos.schoolNetwork.campus;

/** The verified exam centres the sample uses, by School Network slug, with the board's centre numbers and venues. */
const centres = [
  {
    slug: 'lakeview',
    centreNumber: 'U0421',
    capacity: 1200,
    /** What the centre adds to the board's fee, and its UCE pass rates, 2021 to 2025, as Maple verified them. */
    chargeUGX: 20_000,
    rates: [86, 88, 91, 94, 98],
    /** The practicals Lakeview runs for the sitting, by curriculum subject code. */
    practicals: ['BIO', 'CHE', 'PHY', 'ICT'],
    venues: [
      { code: 'U0421', name: 'Lakeview International School', kind: 'main', hall: 'Assembly Hall', address: 'Plot 18, Lakeview Road, Nakasero, Kampala, Uganda', capacity: 1200, lat: 0.3239, lng: 32.5796 },
      { code: 'U0422', name: 'Lakeview Annex', kind: 'annex', hall: 'Main Hall', address: 'Plot 22, Annex Close, Nakasero, Kampala, Uganda', capacity: 1500, lat: 0.3221, lng: 32.5848 },
    ],
  },
  {
    slug: 'greenhill',
    centreNumber: 'U0387',
    capacity: 420,
    chargeUGX: 15_000,
    rates: [86, 88, 90, 92, 95],
    practicals: ['BIO', 'CHE', 'PHY'],
    venues: [{ code: 'U0387', name: 'Greenhill Academy', kind: 'main', hall: 'New Examination Block', address: 'Plot 7, Bell Avenue, Jinja, Uganda', capacity: 420, lat: 0.4427, lng: 33.3072 }],
  },
  {
    slug: 'kigezi',
    centreNumber: 'U0394',
    capacity: 350,
    chargeUGX: 25_000,
    rates: [79, 83, 86, 89, 93],
    practicals: ['BIO', 'CHE', 'PHY'],
    venues: [{ code: 'U0394', name: 'Kigezi Hills College', kind: 'main', hall: 'Main Hall (Block A)', address: 'Plot 3, Makanga Hill, Kabale, Uganda', capacity: 350, lat: -1.2486, lng: 29.9899 }],
  },
] as const;

/** The verified centres outside Uganda, by School Network slug, each with its own board's number and hall. */
const centresAbroad = [
  {
    slug: 'savanna-heights',
    centreNumber: '12345678',
    venues: [{ code: '12345678', name: 'Savanna Heights School', kind: 'main', hall: 'Examination Hall B', address: 'Nairobi, Kenya', capacity: 400, lat: -1.2921, lng: 36.8219 }],
  },
  {
    slug: 'mikoko-bay',
    centreNumber: 'S0123',
    venues: [{ code: 'S0123', name: 'Mikoko Bay Secondary School', kind: 'main', hall: 'Hall 1', address: 'Dar es Salaam, Tanzania', capacity: 360, lat: -6.7924, lng: 39.2083 }],
  },
] as const;

/** The file each centre sent Maple as evidence of its results, and the first year of them. */
const centreResults = { firstYear: 2021, evidence: photos.examDocs.report } as const;

/** UCE 2027 for private candidates, as Maple keeps it: the board's fee, of which its registration fee, and the window. */
const requirement = {
  exam: 'UCE',
  year: 2027,
  category: 'private',
  opensOn: '2026-11-01',
  closesOn: '2027-02-28',
  /** The first paper, as the confirmation page's timetable has it (mockup 14). */
  examsStartOn: '2027-05-10',
  boardFeeUGX: 220_000,
  registrationFeeUGX: 50_000,
  centreChargeUGX: 20_000,
  /** The sitting's subjects with a practical paper, by curriculum subject code. */
  practicalSubjects: ['BIO', 'CHE', 'PHY', 'ICT'],
  /** What each candidate sends on the Documents step. */
  documents: [
    { key: 'identity', label: 'Proof of identity (ID card)', required: true },
    { key: 'report', label: 'Report card (S.3)', required: true },
    { key: 'photo', label: 'Recent passport photo', required: true },
    { key: 'ple', label: 'PLE result slip', required: true },
  ],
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

/** Discover Exam Centres (mockup 03): the three centres she saved, all taking external candidates for the sitting. */
const discover: CentresInput = {
  choice: { country: 'Uganda', board: 'UNEB', exam: 'UCE', year: 2027 },
  near: 'Kampala',
  districts: ['Jinja', 'Kabale', 'Kampala', 'Mbarara', 'Mukono', 'Wakiso'],
  application: { id: 27041, status: 'draft', school: 1, school_name: 'Lakeview International School' },
  results: centres.map((c, i) => {
    const school = home.saved[i];
    const [town, district, km, score] = ([
      ['Kampala', 'Kampala', 0, 74],
      ['Jinja', 'Jinja', 70.4, 69],
      ['Kabale', 'Kabale', 336.1, 66],
    ] as const)[i];
    return {
      school: school.id,
      name: school.name,
      slug: c.slug,
      town,
      district,
      verified: true,
      centre_number: c.centreNumber,
      photo: school.photo,
      capacity: c.capacity,
      places_left: i === 0 ? 1190 : c.capacity,
      centre_charge_ugx: c.chargeUGX,
      register_by: requirement.closesOn,
      board_fee_ugx: requirement.boardFeeUGX,
      total_fee_ugx: requirement.boardFeeUGX + c.chargeUGX,
      availability: 'open',
      venues: c.venues.map(({ code, name, hall }) => ({ code, name, hall })),
      results: c.rates.map((rate, y) => ({ year: centreResults.firstYear + y, rate })),
      distance_km: km,
      score,
      saved: true,
    };
  }),
};

/** Compare Schools (mockup 05): the same three centres side by side, with what each school records of itself. */
const compare: CompareInput = {
  choice: discover.choice,
  near: discover.near,
  application: discover.application,
  centres: discover.results,
  schools: discover.results.map((c) => {
    const slug = c.slug as keyof typeof schoolProspectus;
    const card = schoolNetwork.schools.find((x) => x.id === slug);
    const { teachers, sports, projects } = schoolProspectus[slug];
    const [min_ugx, max_ugx] = card?.admissions.feesUGX ?? [null, null];
    return {
      school: c.school,
      slug: c.slug,
      name: c.name,
      town: c.town,
      district: c.district,
      photo: c.photo,
      distance_km: c.distance_km,
      fees: { min_ugx, max_ugx },
      exam_centre: { verified: true, exams: [...(card?.exam?.exams ?? [])], number: c.centre_number },
      learners: card?.learners ?? null,
      teachers,
      sports: [...sports],
      projects: projects.map((p) => p.title),
    };
  }),
};

/** The learner's school profile (mockup 04), for each of the three centres, by School Network slug. */
const profiles: Readonly<Record<string, ProfileInput>> = Object.fromEntries(
  centres.map((c, i) => {
    const p = schoolProspectus[c.slug];
    const card = schoolNetwork.schools.find((x) => x.id === c.slug);
    const listed = discover.results[i];
    const growth = (now: number, before: number) => ({ count: now, change_pct: Math.round(((now - before) / before) * 1000) / 10 });
    const profile: ProfileInput = {
      school: listed.school,
      slug: c.slug,
      name: listed.name,
      tagline: p.tagline,
      town: listed.town,
      district: listed.district,
      country: 'Uganda',
      stay: card?.stay ?? '',
      levels: [...(card?.levels ?? [])],
      cover: (p.cover ?? listed.photo) as ProfileInput['cover'],
      crest: (card?.crest ?? null) as ProfileInput['crest'],
      learners: card ? growth(card.learners, p.learnersBefore) : null,
      teachers: growth(p.teachers, p.teachersBefore),
      learning_resources: p.learningResources,
      exam_centre: { boards: [...(card?.exam?.boards ?? [])], exams: [...(card?.exam?.exams ?? [])], external: true, number: c.centreNumber, venue: { name: c.venues[0].name, hall: c.venues[0].hall } },
      results: { exam: 'UCE', years: c.rates.map((rate, y) => ({ year: centreResults.firstYear + y, rate, candidates: p.grades[y].candidates, distinctions: p.grades[y].distinctions, credits: p.grades[y].credits, passes: p.grades[y].passes })) },
      projects: p.projects.map((x) => ({ title: x.title, area: x.area, class_label: x.classLabel, photo: (x.photo ?? null) as string | number | null })),
      sports: [...p.sports],
      sports_photo: (p.sportsPhoto ?? null) as ProfileInput['sports_photo'],
      clubs: [...p.clubs],
      campus: p.campus.map((x) => ({ title: x.title, photo: (x.photo ?? null) as string | number | null, available: true })),
      resources: p.resources.map((x) => ({ title: x.title, file_name: x.fileName, content_type: x.fileName.endsWith('.zip') ? 'application/zip' : 'application/pdf', size_bytes: x.bytes, updated_at: x.updatedAt, url: '' })),
      fees: { year: p.fees.year, lines: p.fees.lines.map((l) => ({ label: l.label, amount_ugx: l.amountUGX })), includes: p.fees.includes, verified: true },
      saved: listed.saved,
    };
    return [c.slug, profile];
  }),
);

/** The International Exam Centre Directory (mockup 02): a country's centres together, the country with the most first. */
const directory: DirectoryInput = {
  year: requirement.year,
  centres: [...centres, ...centresAbroad]
    .map((c) => {
      const school = schoolNetwork.schools.findIndex((x) => x.id === c.slug);
      const card = schoolNetwork.schools[school];
      const [venue] = c.venues;
      return {
        school: school + 1,
        slug: c.slug,
        name: card.name,
        town: card.town,
        country: venue.address.split(', ').at(-1) ?? '',
        board: card.curricula[0],
        centre_number: c.centreNumber,
        photo: ((c.slug in schoolProspectus && schoolProspectus[c.slug as keyof typeof schoolProspectus].cover) || card.photo || null) as string | number | null,
        venue: { code: venue.code, name: venue.name, hall: venue.hall },
      };
    })
    .sort((a, b) => Number(b.country === 'Uganda') - Number(a.country === 'Uganda') || a.country.localeCompare(b.country) || a.name.localeCompare(b.name)),
};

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
      places_left: 1190,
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
  /** The files she sent on the Documents step (mockup 09); the seeder stores each file with its own size. */
  documents: [
    { key: 'identity', fileName: 'ruth_nakimuli_id.jpg', at: '2026-12-12T07:24:00Z', size: 27_482, file: photos.examDocs.identity },
    { key: 'report', fileName: 'ruth_nakimuli_s3_report.jpg', at: '2026-12-12T07:27:00Z', size: 51_414, file: photos.examDocs.report },
    { key: 'photo', fileName: 'ruth_nakimuli_photo.jpg', at: '2026-12-12T07:29:00Z', size: 19_799, file: photos.examDocs.photo },
    { key: 'ple', fileName: 'ruth_nakimuli_ple_slip.jpg', at: '2026-12-12T07:31:00Z', size: 33_090, file: photos.examDocs.ple },
  ],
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

/** The Documents step (mockup 09): all four sent; a centre checks them only once the application is with it. */
const documentsStep: DocumentsStepInput = {
  id: 27041,
  reference: 'EX-27041',
  status: 'draft',
  requirement: { id: 1, version: 1, documents: requirement.documents.map((d) => ({ ...d })) },
  documents: candidate.documents.map((d, i) => ({ id: i + 1, key: d.key, file_name: d.fileName, mime_type: 'image/jpeg', size_bytes: d.size, status: 'pending', note: '', at: d.at })),
  guardian: candidate.guardian,
  guardian_consent: candidateStep.guardian_consent,
};

/** Each sample document's picture, by its number. */
const documentThumbs = Object.fromEntries(candidate.documents.map((d, i) => [i + 1, d.file]));

/** The Review step (mockup 10): what the four steps before it saved. */
const reviewStep: ReviewStepInput = {
  application: {
    ...documentsStep,
    learner_name: candidateStep.learner_name,
    personal: candidate.personal,
    fees: centreStep.application.fees,
    sitting: { ...centreStep.centre.venues[1] },
  },
  centre: centreStep.centre.centre,
  subjects: subjectsStep,
};

/**
 * My applications (mockup 11). A learner has one live application for a sitting, so the page belongs to a second
 * candidate: hers was returned for a new passport photo, and two she made before it are closed. The seeder stores each
 * with its timeline; the school's steps are Lakeview's exam office's.
 */
const correcting = {
  learner: { name: 'Asha Namutebi' },
  /** Who at the centre reviewed it. */
  office: { slug: 'lakeview', name: 'Joel Kaggwa' },
  personal: { full_name: 'Asha Namutebi', date_of_birth: '2010-08-22', gender: 'female', nationality: 'Ugandan', id_type: 'national_id', id_number: 'CF10082000317C' },
  academic: candidate.academic,
  guardian: { name: 'Mary Namutebi', relationship: 'mother', phone: '+256 702 345 678', email: 'mary.namutebi@example.com' },
  consent: { by: 'Mary Namutebi', at: '2026-12-13T07:00:00Z', requestedAt: '2026-12-12T16:20:00Z' },
  subjects: candidate.subjects,
  documents: [
    { key: 'identity', fileName: 'asha_namutebi_id.jpg', at: '2026-12-14T11:58:00Z', size: 27_482, file: photos.examDocs.identity, status: 'accepted', note: '' },
    { key: 'report', fileName: 'asha_namutebi_s3_report.jpg', at: '2026-12-14T12:01:00Z', size: 51_414, file: photos.examDocs.report, status: 'accepted', note: '' },
    { key: 'photo', fileName: 'asha_namutebi_photo.jpg', at: '2026-12-14T12:06:00Z', size: 19_799, file: photos.examDocs.photo, status: 'rejected', note: 'The background is not plain.' },
    { key: 'ple', fileName: 'asha_namutebi_ple_slip.jpg', at: '2026-12-14T12:03:00Z', size: 33_090, file: photos.examDocs.ple, status: 'accepted', note: '' },
  ],
  correctionDueAt: '2027-01-15T14:00:00Z',
} as const;

const declared = 'Declared the information true and correct.';

/** Each application with what happened to it, oldest first; `by` is the learner or the school. */
const correctingApplications = [
  {
    id: 27058,
    slug: 'lakeview',
    school: 'Lakeview International School',
    status: 'returned',
    sitting: 'U0422',
    events: [
      { from: null, to: 'draft', note: 'Application started.', at: '2026-12-12T07:00:00Z', by: 'learner' },
      { from: 'draft', to: 'submitted', note: declared, at: '2026-12-14T12:08:00Z', by: 'learner' },
      { from: 'submitted', to: 'under_review', note: '', at: '2026-12-16T06:32:00Z', by: 'school' },
      {
        from: 'under_review',
        to: 'returned',
        note: 'Thank you for your application. We found one item that needs correction before we can complete your registration:\n•  The passport photo does not meet the requirements (the background is not plain). Please upload a new photo with a plain, light-coloured background.',
        at: '2026-12-18T07:24:00Z',
        by: 'school',
      },
    ],
  },
  {
    id: 26987,
    slug: 'greenhill',
    school: 'Greenhill Academy',
    status: 'withdrawn',
    sitting: null,
    events: [
      { from: null, to: 'draft', note: 'Application started.', at: '2026-12-04T09:10:00Z', by: 'learner' },
      { from: 'draft', to: 'submitted', note: declared, at: '2026-12-07T13:45:00Z', by: 'learner' },
      { from: 'submitted', to: 'withdrawn', note: '', at: '2026-12-11T11:17:00Z', by: 'learner' },
    ],
  },
  {
    id: 26855,
    slug: 'kigezi',
    school: 'Kigezi Hills College',
    status: 'rejected',
    sitting: null,
    events: [
      { from: null, to: 'draft', note: 'Application started.', at: '2026-11-18T08:00:00Z', by: 'learner' },
      { from: 'draft', to: 'submitted', note: declared, at: '2026-11-20T10:30:00Z', by: 'learner' },
      { from: 'submitted', to: 'under_review', note: '', at: '2026-11-24T07:15:00Z', by: 'school' },
      { from: 'under_review', to: 'rejected', note: 'We have no places left for private candidates this year.', at: '2026-12-02T08:03:00Z', by: 'school' },
    ],
  },
] as const;

function correctingExam(app: (typeof correctingApplications)[number]): MyApplicationsInput['exams'][number] {
  const live = app.status === 'returned';
  const files = live ? correcting.documents : [];
  return {
    id: app.id,
    reference: `EX-${app.id}`,
    learner_name: correcting.learner.name,
    school_name: app.school,
    exam: 'UCE',
    year: 2027,
    status: app.status,
    draft_step: 'review',
    next_action: { returned: 'Correct your application, then submit again.', withdrawn: 'You withdrew this application.', rejected: 'The school did not accept this application.' }[app.status],
    official: false,
    requirement: { ...documentsStep.requirement, registration_closes_on: requirement.closesOn, exams_start_on: requirement.examsStartOn },
    documents: files.map((d, i) => ({ id: 11 + i, key: d.key, file_name: d.fileName, mime_type: 'image/jpeg', size_bytes: d.size, status: d.status, note: d.note, at: d.at })),
    missing_documents: live ? ['Recent passport photo'] : [],
    guardian: correcting.guardian,
    guardian_consent: { status: 'approved', by: correcting.consent.by, at: correcting.consent.at, requested_at: correcting.consent.requestedAt },
    school_note: live ? app.events[app.events.length - 1].note : '',
    correction_due_at: live ? correcting.correctionDueAt : null,
    submitted_at: app.events[1].at,
    updated_at: app.events[app.events.length - 1].at,
  };
}

const myApplications = {
  opened: correctingApplications[0].id,
  /** What the seeder stores: the candidate's details, and each application with its timeline. */
  candidate: correcting,
  applications: correctingApplications,
  thumbs: Object.fromEntries(correcting.documents.map((d, i) => [11 + i, d.file])),
  input: {
    exams: correctingApplications.map(correctingExam),
    admissions: [{ id: 312, school: 3, school_name: 'Greenhill Academy', status: 'started', started_at: '2026-12-15T09:40:00Z', submitted_at: null }],
    timelines: Object.fromEntries(correctingApplications.map((a) => [a.id, a.events.map((e) => ({ ...e }))])),
  } satisfies MyApplicationsInput,
};

/**
 * The visit in person (mockups 12 and 13): a third candidate, whom Lakeview has accepted and who booked 17 February at
 * 11:00. The seeder stores her application with its timeline, and the exam office's visit times.
 */
const visiting = {
  learner: { name: 'Stella Kirabo' },
  personal: { full_name: 'Stella Kirabo', date_of_birth: '2010-11-05', gender: 'female', nationality: 'Ugandan', id_type: 'national_id', id_number: 'CF10110500283K' },
  academic: candidate.academic,
  guardian: { name: 'Harriet Kirabo', relationship: 'mother', phone: '+256 703 456 789', email: 'harriet.kirabo@example.com' },
  consent: { by: 'Harriet Kirabo', at: '2026-12-08T07:00:00Z', requestedAt: '2026-12-07T16:20:00Z' },
  subjects: candidate.subjects,
  documents: candidate.documents.map((d) => ({ ...d, fileName: d.fileName.replace('ruth_nakimuli', 'stella_kirabo'), at: d.at.replace('2026-12-12', '2026-12-09'), status: 'accepted', note: '' })),
} as const;

const visitingApplication = {
  id: 27033,
  slug: 'lakeview',
  status: 'appointment_scheduled',
  sitting: 'U0422',
  events: [
    { from: null, to: 'draft', note: 'Application started.', at: '2026-12-07T08:00:00Z', by: 'learner' },
    { from: 'draft', to: 'submitted', note: declared, at: '2026-12-09T09:15:00Z', by: 'learner' },
    { from: 'submitted', to: 'under_review', note: '', at: '2026-12-10T06:40:00Z', by: 'school' },
    { from: 'under_review', to: 'accepted', note: '', at: '2026-12-15T07:05:00Z', by: 'school' },
    { from: 'accepted', to: 'appointment_scheduled', note: 'Appointment 2027-02-17T11:00:00+03:00', at: '2026-12-16T10:20:00Z', by: 'learner' },
  ],
} as const;

/** Lakeview's exam office sees candidates on nine February days, for half an hour each, in East African Time. */
const VISIT_DAYS = [16, 17, 18, 19, 22, 23, 24, 25, 26];
const VISIT_STARTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:00'];
const HALF_HOUR_MS = 30 * 60 * 1000;
const visitSlots = VISIT_DAYS.flatMap((day) =>
  VISIT_STARTS.map((start) => {
    const at = new Date(`2027-02-${day}T${start}:00+03:00`);
    return { startsAt: at.toISOString(), endsAt: new Date(at.getTime() + HALF_HOUR_MS).toISOString(), places: 3, location: 'Lakeview International School', office: 'Examinations Office' };
  }),
);
const visitStartsAt = new Date('2027-02-17T11:00:00+03:00').toISOString();
const visitSlotId = visitSlots.findIndex((t) => t.startsAt === visitStartsAt) + 1;

const visit = {
  /** What the seeder stores: the candidate, her application, the office's times and the one she booked. */
  candidate: visiting,
  application: visitingApplication,
  slots: visitSlots,
  booked: visitStartsAt,
  input: {
    application: {
      id: visitingApplication.id,
      reference: `EX-${visitingApplication.id}`,
      learner_name: visiting.learner.name,
      status: visitingApplication.status,
      exam: 'UCE',
      year: 2027,
      sitting: { ...centreStep.centre.venues[1] },
      requirement: { ...documentsStep.requirement, category: requirement.category },
      appointment: {
        slot: visitSlotId,
        starts_at: visitStartsAt,
        ends_at: visitSlots[visitSlotId - 1].endsAt,
        location: visitSlots[visitSlotId - 1].location,
        office: visitSlots[visitSlotId - 1].office,
        bring: '',
      },
    },
    centre: centreStep.centre,
    slots: visitSlots.map((t, i) => ({ id: i + 1, starts_at: t.startsAt, ends_at: t.endsAt, location: t.location, office: t.office, open: true, mine: i + 1 === visitSlotId })),
  } satisfies VisitInput,
};

/**
 * UCE 2027's papers (mockup 14's timetable), with the two electives the sample's candidates take. Times are East
 * African Time. The seeder stores them as Maple's record of the board's timetable.
 */
const papers = [
  { subject: 'ENG', name: 'English', sits_on: '2027-05-10', starts: '09:00', ends: '12:00', minutes: 180 },
  { subject: 'MATH', name: 'Mathematics', sits_on: '2027-05-12', starts: '09:00', ends: '12:00', minutes: 180 },
  { subject: 'BIO', name: 'Biology', sits_on: '2027-05-14', starts: '09:00', ends: '12:00', minutes: 180 },
  { subject: 'CHE', name: 'Chemistry', sits_on: '2027-05-17', starts: '09:00', ends: '12:00', minutes: 180 },
  { subject: 'PHY', name: 'Physics', sits_on: '2027-05-19', starts: '14:00', ends: '17:00', minutes: 180 },
  { subject: 'GEO', name: 'Geography', sits_on: '2027-05-21', starts: '09:00', ends: '12:00', minutes: 180 },
  { subject: 'HPE', name: 'History and Political Education', sits_on: '2027-05-24', starts: '14:00', ends: '17:00', minutes: 180 },
  { subject: 'ICT', name: 'ICT', sits_on: '2027-05-26', starts: '09:00', ends: '12:00', minutes: 180 },
  { subject: 'ENT', name: 'Entrepreneurship', sits_on: '2027-05-28', starts: '09:00', ends: '12:00', minutes: 180 },
];

/**
 * The confirmed registration (mockup 14): a fourth candidate, whom Lakeview checked in person and whose candidate
 * number from the board it recorded. The seeder stores her application with its evidence and timeline.
 */
const registered = {
  learner: { name: 'Martha Kisakye' },
  personal: { full_name: 'Martha Kisakye', date_of_birth: '2009-03-14', gender: 'female', nationality: 'Ugandan', id_type: 'national_id', id_number: 'CF09031400617L' },
  academic: candidate.academic,
  guardian: { name: 'Lydia Kisakye', relationship: 'mother', phone: '+256 704 567 890', email: 'lydia.kisakye@example.com' },
  consent: { by: 'Lydia Kisakye', at: '2026-11-04T07:00:00Z', requestedAt: '2026-11-03T16:20:00Z' },
  subjects: candidate.subjects,
  documents: candidate.documents.map((d) => ({ ...d, fileName: d.fileName.replace('ruth_nakimuli', 'martha_kisakye'), at: d.at.replace('2026-12-12', '2026-11-04'), status: 'accepted', note: '' })),
} as const;

const registeredApplication = {
  id: 27019,
  slug: 'lakeview',
  status: 'official_confirmed',
  sitting: 'U0422',
  events: [
    { from: null, to: 'draft', note: 'Application started.', at: '2026-11-03T08:00:00Z', by: 'learner' },
    { from: 'draft', to: 'submitted', note: declared, at: '2026-11-05T09:15:00Z', by: 'learner' },
    { from: 'submitted', to: 'under_review', note: '', at: '2026-11-06T06:40:00Z', by: 'school' },
    { from: 'under_review', to: 'accepted', note: '', at: '2026-11-10T07:05:00Z', by: 'school' },
    { from: 'accepted', to: 'appointment_scheduled', note: 'Appointment 2026-11-18T10:00:00+03:00', at: '2026-11-11T10:20:00Z', by: 'learner' },
    { from: 'appointment_scheduled', to: 'verification_completed', note: '', at: '2026-11-18T07:25:00Z', by: 'school' },
    { from: 'verification_completed', to: 'official_pending', note: '', at: '2026-11-19T08:10:00Z', by: 'school' },
    { from: 'official_pending', to: 'official_confirmed', note: '', at: '2026-12-10T11:26:00Z', by: 'school' },
  ],
} as const;

/** What the board gave the school for her, confirmed when her timeline says. */
const registeredEvidence = { kind: 'index_number', ref: 'UCE/27/88431', on: '2026-12-10' } as const;

const confirmed = {
  /** What the seeder stores: the candidate, her application, the board's evidence and the sitting's papers. */
  candidate: registered,
  application: registeredApplication,
  evidence: registeredEvidence,
  papers,
  photo: photos.examDocs.photo,
  input: {
    application: {
      id: registeredApplication.id,
      reference: `EX-${registeredApplication.id}`,
      learner_name: registered.learner.name,
      school: centreStep.centre.centre.school,
      exam: 'UCE',
      year: 2027,
      sitting: { ...centreStep.centre.venues[1] },
      requirement: { ...documentsStep.requirement, category: requirement.category },
      personal: registered.personal,
      subjects: [...registered.subjects],
      evidence: { ...registeredEvidence, confirmed_at: registeredApplication.events[7].at },
    },
    centre: centreStep.centre,
    papers,
    school: {
      slug: 'lakeview',
      name: 'Lakeview International School',
      levels: ['O-Level', 'A-Level'],
      facilities: ['Science laboratories', 'Library', 'Boarding houses', 'Sports fields'],
      deadline: '2027-01-15',
      photo: campus.lakeview,
    },
    today: '2026-12-21',
  } satisfies ConfirmedInput,
};

export const examRegistration = {
  /** The independent learner the pages belong to. */
  learner: { name: 'Ruth Nakimuli' },
  centres,
  centresAbroad,
  centreResults,
  requirement,
  home,
  discover,
  compare,
  directory,
  profiles,
  centreStep,
  candidate,
  candidateStep,
  subjectsStep,
  documentsStep,
  documentThumbs,
  reviewStep,
  myApplications,
  visit,
  confirmed,
};
