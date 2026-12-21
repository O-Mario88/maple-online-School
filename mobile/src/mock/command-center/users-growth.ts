/**
 * Sample for Maple Command › Users & Growth › User Management (Edwin's references of 21 Dec 2026), in the shape the Go
 * API answers. The references disagree with each other in one place: the Regions leaderboard adds up to 144,690 people
 * and this page's reference says 128,640. The accounts here are Regions' 144,690, split between the roles as this
 * page's reference splits them. The seeder (api/cmd/seed-design/usersgrowth.go) stores every account, visit and flag
 * these figures count. Illustrative.
 */
import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];
type Row = Schemas['CommandUserRow'];

/** The reference's day. The seeder moves every date by the days since. */
export const today = '2025-01-26';

const grace = require('@/assets/images/mock/cmd-user-grace.jpg') as number;

/** The reference's schools; `pipeline` is the school's row on Command › Institutions. */
export const schools: readonly { name: string; town: string; pipeline: string; pays: boolean }[] = [
  { name: 'Kampala International School', town: 'Kampala City', pipeline: 'sc-891', pays: true },
  { name: 'Green Hills Secondary School', town: 'Kampala', pipeline: 'sc-882', pays: true },
  { name: 'Kampala Academy', town: 'Kampala', pipeline: 'sc-873', pays: false },
  { name: 'Nile High School', town: 'Kampala', pipeline: 'sc-864', pays: true },
  { name: "St. Joseph's College Kampala", town: 'Kampala', pipeline: 'sc-855', pays: true },
];
export const schoolPlan = 'School Pro';

const row = (id: number, name: string, email: string, role: Row['role'], school: string, status: Row['status'], plan: Row['plan'], joined: string): Row => ({
  id,
  ref: `U-${id}`,
  name,
  email,
  role,
  school,
  status,
  country: 'UG',
  plan,
  plan_name: plan === 'school' ? schoolPlan : '',
  joined,
});

const [international, greenHills, academy, nile, stJosephs] = schools.map((s) => s.name);

/** The reference's eight people. `signup` is the address the seeder signs each one up with; the API masks it. */
export const people: readonly (Row & { signup: string })[] = [
  { ...row(784310, 'Grace N.', 'grace.n***@kampalaedu.ug', 'teacher', international, 'active', 'school', '2025-01-10'), signup: 'grace.nakimera@kampalaedu.ug' },
  { ...row(784311, 'David M.', 'david.m***@greenhills.ac.ug', 'teacher', greenHills, 'active', 'school', '2025-01-09'), signup: 'david.mukasa@greenhills.ac.ug' },
  { ...row(784312, 'Aisha K.', 'aisha.k***@kampalacademy.ug', 'student', academy, 'active', 'trial', '2025-01-22'), signup: 'aisha.kirabo@kampalacademy.ug' },
  { ...row(784313, 'Peter O.', 'peter.o***@nilehigh.ug', 'institution', nile, 'active', 'school', '2025-01-05'), signup: 'peter.ochieng@nilehigh.ug' },
  { ...row(784314, 'Sarah M.', 'sarah.m***@greenhills.ac.ug', 'parent', greenHills, 'active', 'free', '2025-01-20'), signup: 'sarah.mbabazi@greenhills.ac.ug' },
  { ...row(784315, 'James T.', 'james.t***@kampalainternat.ug', 'student', international, 'pending', 'trial', '2025-01-26'), signup: 'james.tumusiime@kampalainternat.ug' },
  { ...row(784316, 'Ruth W.', 'ruth.w***@stjosephs.ug', 'teacher', stJosephs, 'active', 'school', '2025-01-18'), signup: 'ruth.wanjiru@stjosephs.ug' },
  { ...row(784317, 'Brian K.', 'brian.k***@kampalacademy.ug', 'student', academy, 'flagged', 'trial', '2025-01-24'), signup: 'brian.katende@kampalacademy.ug' },
];

/** Where the accounts are: how many there are, and how many joined in the last 30 days and the 30 before. */
export const countries: readonly { code: string; users: number; joined: number; before: number }[] = [
  { code: 'KE', users: 41_760, joined: 885, before: 750 },
  { code: 'NG', users: 28_140, joined: 1_086, before: 970 },
  { code: 'UG', users: 24_280, joined: 638, before: 555 },
  { code: 'TZ', users: 18_360, joined: 827, before: 745 },
  { code: 'ZA', users: 12_640, joined: 605, before: 555 },
  { code: 'RW', users: 9_840, joined: 260, before: 228 },
  { code: 'GH', users: 6_430, joined: 324, before: 300 },
  { code: 'GB', users: 3_240, joined: 195, before: 185 },
];

const REGISTERED = countries.reduce((n, c) => n + c.users, 0);
const PAGE = 8;

export const summary: Schemas['CommandUserSummary'] = {
  sample: true,
  days: 30,
  registered: REGISTERED,
  roles: [
    { role: 'student', count: 105_970 },
    { role: 'teacher', count: 14_590 },
    { role: 'admin', count: 5_420 },
    { role: 'parent', count: 18_710 },
  ],
  signups: { value: 4_820, change: 12.4 },
  verified: { value: 94, change: 2 },
  paid: { value: 32, change: 2 },
  flagged: { value: 54, change: 17.4 },
  funnel: [
    { key: 'visited', count: 24_100, pct: 100, roles: [{ role: 'student', count: 17_640 }, { role: 'teacher', count: 2_430 }, { role: 'institution', count: 910 }, { role: 'parent', count: 3_120 }] },
    { key: 'started', count: 9_640, pct: 40, roles: [{ role: 'student', count: 7_060 }, { role: 'teacher', count: 970 }, { role: 'institution', count: 360 }, { role: 'parent', count: 1_250 }] },
    { key: 'completed', count: 4_820, pct: 20, roles: [{ role: 'student', count: 3_530 }, { role: 'teacher', count: 490 }, { role: 'institution', count: 180 }, { role: 'parent', count: 620 }] },
    { key: 'activated', count: 3_615, pct: 15, roles: [{ role: 'student', count: 2_650 }, { role: 'teacher', count: 365 }, { role: 'institution', count: 135 }, { role: 'parent', count: 465 }] },
  ],
  stops: [
    { key: 'email_verification', count: 5_360, pct: 55.6 },
    { key: 'class_choice', count: 1_420, pct: 14.7 },
    { key: 'claim_code', count: 1_080, pct: 11.2 },
    { key: 'guardian_consent', count: 920, pct: 9.5 },
  ],
  channels: [
    { key: 'direct', count: 1_930, pct: 40 },
    { key: 'school_link', count: 1_210, pct: 25.1 },
    { key: 'referral_code', count: 720, pct: 14.9 },
    { key: 'search', count: 530, pct: 11 },
    { key: 'other', count: 430, pct: 8.9 },
  ],
};

/** What the figures above are measured against, and free months ended and paid for, which came before Maple kept them. */
export const evidence = {
  verifiedNow: 0.94,
  verifiedBefore: 0.92,
  flaggedBefore: 46,
  trials: { ended: 3_640, paid: 1_165, endedBefore: 3_400, paidBefore: 1_020 },
  flagReasons: ['Several accounts opened from one phone', 'Signed in from two countries on one day', 'Reported by another person'],
};

export const page: Schemas['CommandUserPage'] = {
  results: people.map(({ signup: _, ...r }) => r),
  total: REGISTERED,
  page: 1,
  pages: Math.ceil(REGISTERED / PAGE),
  countries: countries.map((c) => c.code).toSorted(),
};

const { signup: _signup, ...graceRow } = people[0];
export const person: Schemas['CommandUser'] & { photo: number } = {
  ...graceRow,
  photo: grace,
  phone: '+256*******45',
  photo_url: null,
  email_verified: true,
  teacher_checked: true,
  guardian_status: 'not_required',
  mfa: true,
  qr_badge: false,
  last_sign_in: '2025-01-26T10:14:00+03:00',
  devices: ['Laptop', 'iPhone'],
  suspend_reason: '',
  flag_reason: '',
  schools: [{ school_id: 1, name: international, role: 'class_teacher', town: 'Kampala City', country: 'UG', status: 'active', primary: true }],
  family: [],
  billing: { plan: 'school', name: schoolPlan, billing: 'Monthly', until: '2025-02-25', trial_ends: null },
  events: [
    { at: '2025-01-26T10:14:00+03:00', action: 'Signed in (MFA)', detail: '' },
    { at: '2025-01-25T16:32:00+03:00', action: 'Updated class: S.4 Physics', detail: '' },
    { at: '2025-01-24T09:07:00+03:00', action: 'Changed profile details', detail: '' },
    { at: '2025-01-23T14:41:00+03:00', action: 'Added student (12 accounts)', detail: '' },
  ],
  data_requests: [],
  admin_request: null,
  actions: ['suspend', 'reset-password', 'sign-out', 'flag', 'make-admin'],
};
