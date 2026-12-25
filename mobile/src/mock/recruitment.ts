/**
 * Sample for Recruitment & transitions (Edwin's School Connect mockup 20, approved 19 Dec 2026), at Lakeview. The
 * mockup's figures are kept where they agree with each other and with Lakeview's profile: 1,240 learners, 5,200
 * profile visits in all, and a conversion rate of the funnel's own 71 in 872. The people are the candidates of its
 * exam pages, Ruth Nakimuli, who saved the school, and five more. The seeder (api/cmd/seed-design/recruitment.go)
 * stores the five, and the figures from before Maple's records. Illustrative.
 */
import type { RecruitmentInput } from '@/features/school/recruitment/recruitment';

import { examRegistration } from './exam-registration';
import { examReview } from './exam-review';
import { examVisits } from './exam-visits';

type Shared = RecruitmentInput['admitted'][number]['shared'];
type Prospect = RecruitmentInput['prospective'][number];

const AS_OF = '2026-12-21T12:00:00+03:00';
const DAY_MS = 24 * 60 * 60 * 1000;
const daysBefore = (days: number) => new Date(new Date(AS_OF).getTime() - days * DAY_MS).toISOString();

const documents = [
  { id: 'report', file: 'report-2026.pdf' },
  { id: 'birth', file: 'birth-certificate.pdf' },
  { id: 'photo', file: 'passport-photo.jpg' },
  { id: 'guardianId', file: 'guardian-national-id.jpg' },
];

const lydia: Shared = {
  applying_for: 'Senior Secondary (S.1)',
  applicant: { first: 'Lydia', last: 'Atim', dob: '2013-06-02', gender: 'Female', nationality: 'Ugandan' },
  guardian: { name: 'Susan Atim', relationship: 'Mother', phone: '+256706112204', email: 'susan.atim@example.com', address: 'Kira, Wakiso' },
  current: { school: 'Home study', grade: 'P.7', year: '2026' },
  academic: { stream: 'Sciences', subjects: ['Mathematics', 'English Language', 'Biology'], ple_aggregate: 9, ple_index: '013344/057', ple_year: 2026, boarding: 'Day' },
  documents,
};

const hope: Shared = {
  applying_for: 'Senior Five (S.5)',
  applicant: { first: 'Hope', last: 'Nansamba', dob: '2009-02-19', gender: 'Female', nationality: 'Ugandan' },
  guardian: { name: 'Fred Nansamba', relationship: 'Father', phone: '+256706112205', email: 'fred.nansamba@example.com', address: 'Kyanja, Kampala' },
  current: { school: 'Home study', grade: 'S.4', year: '2026' },
  academic: { stream: 'Sciences', subjects: ['Biology', 'Chemistry', 'Mathematics'], ple_aggregate: 7, ple_index: '013344/021', ple_year: 2022, boarding: 'Boarding' },
  documents,
};

/** The people the seeder stores, each at the furthest step they took and how many days ago. */
const people = [
  { name: 'Esther Nabirye', country: 'UG', classLevel: 'S2', step: 'saved', daysAgo: 0, returning: false, shared: null },
  { name: 'Collins Wanyama', country: 'KE', classLevel: 'S4', step: 'started', daysAgo: 1, returning: false, shared: null },
  { name: 'Lydia Atim', country: 'UG', classLevel: 'P7', step: 'applied', daysAgo: 3, returning: false, shared: lydia },
  { name: 'Mark Ssebunya', country: 'UG', classLevel: 'S1', step: 'saved', daysAgo: 4, returning: true, shared: null },
  { name: 'Hope Nansamba', country: 'UG', classLevel: 'S4', step: 'offered', daysAgo: 4, returning: false, shared: hope },
] as const;

/**
 * What happened between the school and its candidates over two years, Maple's records included: this month's thirty
 * days, the month before, the rest of the year and the year before. learners is the change in its roll.
 */
const history = {
  thisMonth: { engaged: 546, applied: 187, offered: 71, declined: 125, enrolled: 32, independent: 6, learners: 32 },
  lastMonth: { engaged: 470, applied: 160, offered: 53, declined: 110, enrolled: 26, independent: 5, learners: 26 },
  thisYear: { engaged: 3900, applied: 900, offered: 330, declined: 620, enrolled: 120, independent: 26, learners: 21 },
  yearBefore: { engaged: 2600, applied: 620, offered: 300, declined: 466, enrolled: 120, independent: 30, learners: 1161 },
};

/** Visits to its profile in each of the last twelve months, oldest first. */
const visits = [230, 210, 250, 290, 330, 310, 370, 430, 500, 643, 765, 872];

/** When Ruth Nakimuli saved the school. */
const SAVED_AT = new Date('2026-12-13T08:00:00+03:00').toISOString();

const STAGE = { saved: 'discovery', started: 'ready', applied: 'applied' } as const;

const interested: Prospect[] = people.flatMap((p, i) =>
  p.step === 'offered'
    ? []
    : [
        {
          learner: 100 + i,
          name: p.name,
          context: p.returning ? 'returning' : p.country === 'UG' ? 'independent' : 'overseas',
          interest: p.shared?.applying_for ?? p.classLevel,
          stage: STAGE[p.step],
          last_activity: daysBefore(p.daysAgo),
          invited_at: null,
          application: p.step === 'saved' ? null : 500 + i,
          shared: p.shared,
        },
      ],
);

const { myApplications, visit, confirmed, requirement, learner } = examRegistration;

const candidate = (id: number, name: string, at: string): Prospect => ({
  learner: id,
  name,
  context: 'independent',
  interest: `${requirement.exam} ${requirement.year}`,
  stage: 'engaged',
  last_activity: at,
  invited_at: null,
  application: null,
  shared: null,
});

const candidates: Prospect[] = [
  ...examReview.candidates.map((c) => candidate(c.id, c.learner.name, c.events[1].at)),
  ...examVisits.candidates.map((c) => candidate(c.id, c.learner.name, c.events[1].at)),
  candidate(myApplications.applications[0].id, myApplications.candidate.learner.name, myApplications.applications[0].events[1].at),
  candidate(visit.application.id, visit.candidate.learner.name, visit.application.events[1].at),
  candidate(confirmed.application.id, confirmed.candidate.learner.name, confirmed.application.events[1].at),
];

const ruth: Prospect = { ...candidate(99, learner.name, SAVED_AT), interest: '', stage: 'discovery' };

const time = (p: Prospect) => new Date(p.last_activity).getTime();

const page: RecruitmentInput = {
  as_of: AS_OF,
  school_name: 'Lakeview International School',
  kpis: {
    external_candidates: 248,
    external_candidates_before: 218,
    active_enrolments: 1240,
    active_enrolments_before: 1208,
    conversion_rate: 71 / 872,
    conversion_rate_before: 53 / 765,
    transitions_12m: 178,
    transitions_prior_12m: 120,
    independent_transitions_12m: 37,
    independent_transitions_prior_12m: 30,
    admissions_this_month: 32,
    admissions_last_month: 26,
  },
  funnel: { days: 30, discovery: 872, engaged: 546, applied: 187, admitted: 71 },
  trend: visits.map((n, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, discovery: n })),
  prospective: [...interested, ...candidates, ruth].sort((a, b) => time(b) - time(a)),
  admitted: people.flatMap((p, i) => (p.step === 'offered' ? [{ id: 500 + i, learner: 100 + i, name: p.name, applying_for: p.shared.applying_for, offered_at: daysBefore(p.daysAgo), shared: p.shared }] : [])),
  min_cohort: 5,
};

export const recruitment = { slug: 'lakeview', people, history, visits, savedAt: SAVED_AT, page };
