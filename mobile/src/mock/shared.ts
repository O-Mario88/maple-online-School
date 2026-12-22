/** Fixtures for screens that open over any portal (design builds only; never bundled in deployment). */

import type { MicState } from '@/lib/classroom';

import { alignmentLevel } from './command-center/alignment';
import { settlements } from './command-center/settlements';
import { learnerDashboard } from './learner-dashboard';
import { photos } from './photos';
import { subjectLibraryResponse } from './subject-library';
import { bodyOf, teacherApplicationResponse } from './teacher-application';
import { Maple } from '@/constants/maple';

export * as access from './access';

function role(name: string): number {
  return photos.roles[name];
}

/** The role and school switcher's modes (design builds; real builds list the person's portals). */
export const contexts = [
  {
    key: 'learner',
    portal: 'learner' as const,
    accountKey: 'student' as const,
    title: 'Learner Mode',
    tagline: 'Student • Daniel Okello (Senior 2)',
    detail: 'Access your lessons, classes, practice, and progress. Continue your personalized learning journey.',
    short: 'Access your lessons, classes, practice, and progress.',
    icon: 'cap' as const,
    tint: Maple.blue,
    tile: role('icon-learner'),
    photo: role('learner'),
  },
  {
    key: 'tutor',
    portal: 'teacher' as const,
    accountKey: 'teacher' as const,
    title: 'Independent Tutor Mode',
    tagline: 'Teacher • Sarah N. (Teach & Earn)',
    detail: 'Create and manage your own classes, students, storefront, and learning resources.',
    short: 'Create and manage your own classes and students.',
    icon: 'person' as const,
    tint: Maple.blue,
    tile: role('icon-tutor'),
    photo: role('tutor'),
  },
  {
    key: 'school-teacher',
    portal: 'teacher' as const,
    accountKey: 'teacher' as const,
    title: 'School Teacher Mode',
    tagline: 'Teacher • Sarah N. (Green Valley School)',
    detail: 'Access your school classes, curriculum, students, assignments, and school resources.',
    short: 'Access your school classes and curriculum.',
    icon: 'school' as const,
    tint: Maple.successText,
    tile: role('icon-teacher'),
    photo: role('teacher'),
  },
  {
    key: 'parent',
    portal: 'parent' as const,
    accountKey: 'parent' as const,
    title: 'Parent Mode',
    tagline: 'Parent • Grace Namukasa (4 Children)',
    detail: "Track your child's progress, attendance, assignments, and learning activities.",
    short: "Track your child's progress and learning activities.",
    icon: 'people' as const,
    tint: '#EC4899',
    tile: role('icon-parent'),
    photo: role('parent'),
  },
  {
    key: 'school',
    portal: 'school' as const,
    accountKey: 'institution' as const,
    title: 'Institution Admin Mode',
    tagline: 'Principal • Dr. James Mukasa (Kampala Hill School)',
    detail: 'Manage school rosters, timetable, attendance monitor, fee collection, academic year, and staff roles.',
    short: 'Manage school rosters, timetable, fees, and staff.',
    icon: 'grid' as const,
    tint: Maple.warning,
  },
  {
    key: 'command',
    portal: 'command' as const,
    accountKey: 'admin' as const,
    title: 'Platform Admin Mode',
    tagline: 'Platform Admin • Amina Kato (Maple Command)',
    detail: 'Oversee platform health, school pipeline, trust & safety queue, revenue reconciliation, and teacher payouts.',
    short: 'Oversee schools, trust & safety, revenue, and ops.',
    icon: 'settings' as const,
    tint: Maple.navy,
  },
];

export type DemoAccountKey = 'student' | 'teacher' | 'parent' | 'institution' | 'admin';

const SHARED_MEMBERSHIPS = [
  {
    institution_id: 1,
    institution_name: 'Maple Online School',
    role: 'headteacher',
    status: 'active' as const,
    sees_finances: true,
  },
  {
    institution_id: 2,
    institution_name: 'Green Valley School',
    role: 'class_teacher',
    status: 'active' as const,
  },
  {
    institution_id: 3,
    institution_name: 'Kampala Hill School',
    role: 'headteacher',
    status: 'active' as const,
  },
];

const SHARED_CHILDREN = [
  { user_id: 201, full_name: 'Mary N.', relationship: 'Mother' },
  { user_id: 202, full_name: 'Daniel O.', relationship: 'Mother' },
  { user_id: 203, full_name: 'Grace N.', relationship: 'Mother' },
  { user_id: 204, full_name: 'Samuel N.', relationship: 'Mother' },
];

/** Dummy accounts for all 5 platform roles so every portal can be tested end-to-end. */
export const demoAccounts = {
  student: {
    key: 'student' as const,
    portal: 'learner' as const,
    name: 'Daniel Okello',
    email: 'student@maple.school',
    role: 'Student • Senior 2 · Maple Online School',
    photo: role('daniel'),
    me: {
      id: 101,
      email: 'student@maple.school',
      full_name: 'Daniel Okello',
      role: 'student' as const,
      country_code: 'UG',
      memberships: SHARED_MEMBERSHIPS,
      children: SHARED_CHILDREN,
    },
  },
  teacher: {
    key: 'teacher' as const,
    portal: 'teacher' as const,
    name: 'Sarah N.',
    email: 'teacher@maple.school',
    role: 'Teacher • Mathematics · Green Valley School',
    photo: role('sarah'),
    me: {
      id: 102,
      email: 'teacher@maple.school',
      full_name: 'Sarah N.',
      role: 'teacher' as const,
      country_code: 'UG',
      memberships: SHARED_MEMBERSHIPS,
      children: SHARED_CHILDREN,
    },
  },
  parent: {
    key: 'parent' as const,
    portal: 'parent' as const,
    name: 'Grace Namukasa',
    email: 'parent@maple.school',
    role: 'Parent • 4 Children Across 4 Schools',
    photo: role('parent'),
    me: {
      id: 103,
      email: 'parent@maple.school',
      full_name: 'Grace Namukasa',
      role: 'parent' as const,
      country_code: 'UG',
      memberships: SHARED_MEMBERSHIPS,
      children: SHARED_CHILDREN,
    },
  },
  institution: {
    key: 'institution' as const,
    portal: 'school' as const,
    name: 'Dr. James Mukasa',
    email: 'institution@maple.school',
    role: 'Institution Admin • Kampala Hill School',
    photo: role('teacher'),
    me: {
      id: 104,
      email: 'institution@maple.school',
      full_name: 'Dr. James Mukasa',
      role: 'institution' as const,
      country_code: 'UG',
      memberships: SHARED_MEMBERSHIPS,
      children: SHARED_CHILDREN,
    },
  },
  admin: {
    key: 'admin' as const,
    portal: 'command' as const,
    name: 'Amina Kato',
    email: 'admin@maple.school',
    role: 'Platform Admin • Maple Command Centre',
    photo: role('tutor'),
    me: {
      id: 105,
      email: 'admin@maple.school',
      full_name: 'Amina Kato',
      role: 'admin' as const,
      country_code: 'UG',
      memberships: SHARED_MEMBERSHIPS,
      children: SHARED_CHILDREN,
    },
  },
};

type DemoPortal = 'learner' | 'teacher' | 'parent' | 'school' | 'command';
const DEMO_PORTAL_KEYS: Record<DemoPortal, DemoAccountKey> = {
  learner: 'student',
  teacher: 'teacher',
  parent: 'parent',
  school: 'institution',
  command: 'admin',
};

/** The portal named by `?as=` in a design-build address, so a page can be opened straight in any role. */
export function demoPortalFromSearch(search: string): DemoPortal | null {
  // iOS and Android have no address bar, so there is nothing to read.
  if (!search) return null;
  const as = new URLSearchParams(search).get('as');
  return as && as in DEMO_PORTAL_KEYS ? (as as DemoPortal) : null;
}

const startPortal = demoPortalFromSearch(globalThis.location?.search ?? '');
let activeDemoKey: DemoAccountKey = startPortal ? DEMO_PORTAL_KEYS[startPortal] : 'student';

export function getActiveDemoAccount() {
  return demoAccounts[activeDemoKey];
}

export function setActiveDemoAccount(key: DemoAccountKey) {
  activeDemoKey = key;
  return demoAccounts[activeDemoKey];
}

export function setActiveDemoByPortal(portal: DemoPortal) {
  activeDemoKey = DEMO_PORTAL_KEYS[portal];
  return demoAccounts[activeDemoKey];
}

export function setActiveDemoByEmail(email: string) {
  const lower = email.trim().toLowerCase();
  // A demo address is its own account. Every one ends in @maple.school, so the guesses below
  // only read the name before the @ (reading all of it made every demo account the school's).
  const exact = (Object.keys(demoAccounts) as DemoAccountKey[]).find((k) => demoAccounts[k].email === lower);
  if (exact) {
    activeDemoKey = exact;
    return demoAccounts[activeDemoKey];
  }
  const name = lower.split('@')[0] ?? '';
  return setActiveDemoByName(name);
}

/** The demo account a typed-in address most likely means, from the name before its @. */
function setActiveDemoByName(lower: string) {
  if (lower.includes('teacher') || lower.includes('sarah') || lower.includes('tutor')) {
    activeDemoKey = 'teacher';
  } else if (lower.includes('parent') || lower.includes('grace') || lower.includes('family') || lower.includes('mary')) {
    activeDemoKey = 'parent';
  } else if (lower.includes('institution') || lower.includes('school') || lower.includes('principal') || lower.includes('james')) {
    activeDemoKey = 'institution';
  } else if (lower.includes('admin') || lower.includes('command') || lower.includes('amina')) {
    activeDemoKey = 'admin';
  } else {
    activeDemoKey = 'student';
  }
  return demoAccounts[activeDemoKey];
}

/** Accounts signed in on this device, for the switcher's "Your Accounts" list. */
export const accounts = [
  {
    key: 'student' as const,
    portal: 'learner' as const,
    name: 'Daniel Okello',
    email: 'student@maple.school',
    role: 'Student • Senior 2 · Maple Online School',
    photo: role('daniel'),
    current: true,
  },
  {
    key: 'teacher' as const,
    portal: 'teacher' as const,
    name: 'Sarah N.',
    email: 'teacher@maple.school',
    role: 'Teacher • Mathematics · Green Valley School',
    photo: role('sarah'),
    current: false,
  },
  {
    key: 'parent' as const,
    portal: 'parent' as const,
    name: 'Grace Namukasa',
    email: 'parent@maple.school',
    role: 'Parent • 4 Children Across 4 Schools',
    photo: role('parent'),
    current: false,
  },
  {
    key: 'institution' as const,
    portal: 'school' as const,
    name: 'Dr. James Mukasa',
    email: 'institution@maple.school',
    role: 'Institution Admin • Kampala Hill School',
    photo: role('teacher'),
    current: false,
  },
  {
    key: 'admin' as const,
    portal: 'command' as const,
    name: 'Amina Kato',
    email: 'admin@maple.school',
    role: 'Platform Admin • Maple Command Centre',
    photo: role('tutor'),
    current: false,
  },
];

export const concern = {
  kinds: ['Someone made me feel unsafe', 'Bullying or unkind messages', 'Wrong or harmful content', 'Payment problem', 'Something else'],
  promise: 'A trained person reads every report within 24 hours. Safety reports go to the front of the queue.',
  helpline: 'Call the Uganda child helpline on 116 (free).',
};

export const checkout = {
  item: 'UCE Mathematics: Quadratics Mastery',
  seller: 'Mr. Daniel Ssempala',
  priceUGX: 45000,
  walletUGX: 12000,
  methods: ['MTN MoMo', 'Airtel Money', 'Card', 'Maple wallet'],
  guarantee: 'Your money is held until the lessons are delivered. Full refund within 7 days if you change your mind.',
};

const face = (i: number) => photos.classFaces[i];

/** The live virtual classroom, as in Edwin's reference design. */
export const classroom = {
  slug: 'p7-maths-revision-bootcamp',
  title: 'Primary 7 Mathematics Revision Bootcamp',
  board: 'UNEB · Primary 7',
  students: 82,
  teacher: 'Ms. Sarah Kimani',
  elapsedSeconds: 42 * 60 + 18,
  lengthSeconds: 2 * 3600,
  stage: photos.classStage,
  tiles: [
    { name: 'Ms. Sarah Kimani', photo: photos.classTiles[0], speaking: true },
    { name: 'Daniel Okello', photo: photos.classTiles[1], speaking: false },
    { name: 'Aisha Bello', photo: photos.classTiles[2], speaking: false },
    { name: 'Brian Turyamureba', photo: photos.classTiles[3], speaking: false },
    { name: 'Grace Nambatya', photo: photos.classTiles[4], speaking: false },
  ],
  participants: [
    {
      name: 'Ms. Sarah Kimani',
      role: 'teacher' as const,
      mic: 'on' as MicState,
      hand: false,
      note: 'Teacher, host',
      photo: face(0),
    },
    {
      name: 'Daniel Okello',
      role: 'student' as const,
      mic: 'off' as MicState,
      hand: true,
      note: 'Student',
      photo: face(1),
    },
    {
      name: 'Aisha Bello',
      role: 'student' as const,
      mic: 'on' as MicState,
      hand: false,
      note: 'Student',
      photo: face(2),
    },
    {
      name: 'Brian Turyamureba',
      role: 'student' as const,
      mic: 'muted' as MicState,
      hand: true,
      note: 'Student',
      photo: face(3),
    },
    {
      name: 'Grace Nambatya',
      role: 'student' as const,
      mic: 'muted' as MicState,
      hand: false,
      note: 'Student',
      photo: face(4),
    },
    {
      name: 'Ivan Ssemanda',
      role: 'student' as const,
      mic: 'muted' as MicState,
      hand: true,
      note: 'Student',
      photo: face(5),
    },
  ],
  chat: [
    {
      who: 'Aisha Bello',
      at: '10:23 AM',
      text: 'Thank you teacher, that makes sense! 🙌',
      photo: face(2),
      teacher: false,
    },
    {
      who: 'Daniel Okello',
      at: '10:24 AM',
      text: 'Can we also try one with mixed numbers?',
      photo: face(1),
      teacher: false,
    },
    {
      who: 'Mariam Ndagire',
      at: '10:25 AM',
      text: 'Yes please 🙏',
      photo: face(4),
      teacher: false,
    },
    {
      who: 'Ivan Ssemanda',
      at: '10:25 AM',
      text: 'I still find it hard to get the common denominator.',
      photo: face(5),
      teacher: false,
    },
    {
      who: 'Ms. Sarah Kimani',
      at: '10:26 AM',
      text: "Great question Ivan. Let's do another example together now.",
      photo: face(0),
      teacher: true,
    },
  ],
  chatCount: 12,
  transcript: [
    {
      at: '10:12',
      who: 'Ms. Sarah Kimani',
      text: 'Today we are going to learn how to add and subtract fractions.',
    },
    {
      at: '10:18',
      who: '',
      text: 'First, we need a common denominator. This is the smallest number that both denominators can divide into.',
    },
    {
      at: '10:25',
      who: '',
      text: 'For example, for 3/4 and 2/3, the common denominator is 12.',
    },
    {
      at: '10:31',
      who: '',
      text: 'So we convert 3/4 to 9/12 and 2/3 to 8/12.',
    },
    {
      at: '10:36',
      who: '',
      text: 'Now we add the numerators: 9/12 + 8/12 = 17/12.',
    },
    {
      at: '10:43',
      who: '',
      text: 'Since 17/12 is an improper fraction, we change it to a mixed number: 1 5/12.',
    },
    { at: '10:46', who: '', text: "Let's try another example together." },
  ],
  notes: {
    title: 'Fractions: Adding and Subtracting',
    steps: [
      'Find a common denominator (LCM).',
      'Convert each fraction to the common denominator.',
      'Add or subtract the numerators.',
      'Simplify the answer.',
      'Change to a mixed number if needed.',
    ],
    keyPoint: 'When adding or subtracting fractions, the denominator must be the same.',
    examples: ['3/4 + 2/3 = 17/12 = 1 5/12', '5/6 – 1/4 = 7/12'],
  },
  assignments: [
    {
      title: 'Practice Questions 1',
      kind: 'Homework',
      due: 'Due: Nov 8, 2026 · 11:59 PM',
      tint: Maple.blue,
      soft: Maple.blueSoft,
      status: 'todo' as const,
    },
    {
      title: 'Past Paper Section A',
      kind: 'Past Paper',
      due: 'Due: Nov 10, 2026 · 11:59 PM',
      tint: '#F97316',
      soft: Maple.warningSoft,
      status: 'todo' as const,
    },
    {
      title: 'Fractions Mini Quiz',
      kind: 'Quiz',
      due: 'Due: Nov 8, 2026 · 5:00 PM',
      tint: Maple.blue,
      soft: Maple.blueSoft,
      status: 'todo' as const,
    },
  ],
  resources: [
    { title: 'Fractions revision notes', meta: 'PDF · 1.2 MB' },
    { title: 'PLE 2025 Paper 1', meta: 'PDF · 860 KB' },
    { title: 'Today’s whiteboard', meta: 'Image · 420 KB' },
  ],
  poll: {
    question: 'Which is bigger: 3/4 or 2/3?',
    options: ['3/4', '2/3', 'They are equal'],
    votes: [41, 18, 6],
  },
  rooms: [
    { name: 'Room 1 · Adding fractions', members: 6 },
    { name: 'Room 2 · Mixed numbers', members: 6 },
    { name: 'Room 3 · Word problems', members: 5 },
  ],
  recording: 'This class is being recorded. The recording and transcript appear in your Library about an hour after class.',
};

/** The demo classes, shared by the class list and each class's roster. */
const MOCK_CLASSES = [
  {
    id: 1,
    title: 'O-Level Mathematics',
    class_level: 2,
    class_level_name: 'Senior 2',
    subject_name: 'Mathematics',
    teacher: 102,
    teacher_name: 'Sarah N.',
    institution: 1,
    visibility: 'private',
    is_published: true,
    created_at: '2026-01-10T08:00:00Z',
    student_count: 32,
  },
  {
    id: 2,
    title: 'O-Level Science',
    class_level: 2,
    class_level_name: 'Senior 2',
    subject_name: 'Science',
    teacher: 102,
    teacher_name: 'Sarah N.',
    institution: 1,
    visibility: 'private',
    is_published: true,
    created_at: '2026-01-10T08:00:00Z',
    student_count: 28,
  },
  {
    id: 3,
    title: 'Senior 5 Mathematics',
    class_level: 3,
    class_level_name: 'Senior 3',
    subject_name: 'Mathematics',
    teacher: 102,
    teacher_name: 'Sarah N.',
    institution: 2,
    visibility: 'private',
    is_published: true,
    created_at: '2026-01-10T08:00:00Z',
    student_count: 24,
  },
  {
    id: 4,
    title: 'Primary 6 Mathematics',
    class_level: 6,
    class_level_name: 'Primary 6',
    subject_name: 'Mathematics',
    teacher: 103,
    teacher_name: 'Mr. Kato',
    institution: 1,
    visibility: 'private',
    is_published: true,
    created_at: '2026-01-10T08:00:00Z',
    student_count: 30,
  },
];

/** A list the way the real API sends it: `{ count, results }`. */
interface SampleMessage {
  id: number;
  author: { id: number; name: string };
  body: string;
  created_at: string;
}

interface SampleSummary {
  id: number;
  subject: string;
  category: 'academic' | 'admissions' | 'events' | 'announcements';
  class_name?: string;
  student: { id: number; name: string };
  staff: { id: number; name: string };
  last_message_at: string;
  last_body: string;
  last_author: string;
  starred: boolean;
  archived: boolean;
  unread: boolean;
  message_count: number;
}

const minsAgo = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();

const SAMPLE_INBOX = [
  {
    id: 1,
    title: 'Mathematics live class in 2 hours',
    body: 'Ms. Sarah N. scheduled O-Level Mathematics at 3:00 PM.',
    kind: 'lesson',
    read_at: null,
    created_at: '2026-10-26T10:00:00Z',
    link: '/learn/live',
  },
  {
    id: 2,
    title: 'Assignment graded: Fractions test',
    body: 'You scored 92% on End of Topic Test – Fractions.',
    kind: 'grade',
    read_at: null,
    created_at: '2026-10-25T14:20:00Z',
    link: '/learn/assignments',
  },
  {
    id: 3,
    title: 'Voice note from your teacher',
    body: 'Ms. Sarah N. shared a 20-second progress update.',
    kind: 'message',
    read_at: '2026-10-24T18:00:00Z',
    created_at: '2026-10-24T09:15:00Z',
    link: '/messages',
  },
];

/**
 * Daniel's notifications as the design database holds them: his home's notices, newest first, and then the
 * sample inbox (api cmd/seed-design/learnerhome.go), so the top bar's count matches the real build's.
 */
function learnerInbox() {
  const notices = learnerDashboard.notices.map((n, i) => ({
    id: 100 + i,
    title: n.title,
    body: n.detail,
    kind: 'announcement',
    read_at: null as string | null,
    created_at: minsAgo(60 * (i + 1)),
    link: n.href,
  }));
  return [...notices, ...SAMPLE_INBOX];
}

const SAMPLE_RECIPIENTS = [
  { id: 201, name: 'Mary N.', class_name: 'O-Level Mathematics', parent_name: 'Grace Namukasa' },
  { id: 202, name: 'Daniel Okello', class_name: 'O-Level Science', parent_name: 'Grace Namukasa' },
  { id: 203, name: 'Emmanuel K.', class_name: 'O-Level Mathematics', parent_name: 'Joseph Kato' },
  { id: 204, name: 'Grace A.', class_name: 'O-Level Science', parent_name: 'Beatrice Akol' },
  { id: 205, name: 'Peter M.', class_name: 'O-Level English', parent_name: 'Esther Mukasa' },
  { id: 206, name: 'Aisha N.', class_name: 'O-Level Mathematics', parent_name: 'Hassan Nsubuga' },
  { id: 207, name: 'Samuel N.', class_name: 'Holiday Bootcamp', parent_name: 'Grace Namukasa' },
  { id: 208, name: 'Grace N.', class_name: 'Senior 5 Mathematics', parent_name: 'Grace Namukasa' },
] as const;

const SAMPLE_THREADS: readonly SampleSummary[] = [
  {
    id: 1,
    subject: 'Mary’s weekly progress',
    category: 'academic',
    class_name: 'O-Level Mathematics',
    student: { id: 201, name: 'Mary N.' },
    staff: { id: 102, name: 'Ms. Sarah N.' },
    last_message_at: minsAgo(18),
    last_body: 'She finished the Quadratic Equations worksheet early tonight and asked if she can try the extension problems too!',
    last_author: 'Grace Namukasa',
    starred: true,
    archived: false,
    unread: true,
    message_count: 3,
  },
  {
    id: 3,
    subject: 'Question on Quadratic Equations Q2',
    category: 'academic',
    class_name: 'O-Level Mathematics',
    student: { id: 203, name: 'Emmanuel K.' },
    staff: { id: 102, name: 'Ms. Sarah N.' },
    last_message_at: minsAgo(42),
    last_body: 'That makes complete sense now—I got (2x - 5)(x + 1) = 0 so x = 2.5 or x = -1. Thank you!',
    last_author: 'Emmanuel K.',
    starred: false,
    archived: false,
    unread: true,
    message_count: 3,
  },
  {
    id: 4,
    subject: 'Friday Science Practical — Lab Checklist',
    category: 'events',
    class_name: 'O-Level Science',
    student: { id: 204, name: 'Grace A.' },
    staff: { id: 102, name: 'Ms. Sarah N.' },
    last_message_at: minsAgo(125),
    last_body: 'Got it Ms. Sarah! Will we be plotting the cooling curve during the live session or submitting the graph afterwards?',
    last_author: 'Grace A.',
    starred: true,
    archived: false,
    unread: true,
    message_count: 2,
  },
  {
    id: 5,
    subject: 'Term 3 Parent-Teacher Conference Slot',
    category: 'events',
    class_name: 'O-Level English',
    student: { id: 205, name: 'Peter M.' },
    staff: { id: 102, name: 'Ms. Sarah N.' },
    last_message_at: minsAgo(310),
    last_body: 'Yes! I have reserved Thursday 4:30–4:45 PM for your family and added the Maple live room link to the calendar.',
    last_author: 'Ms. Sarah N.',
    starred: false,
    archived: false,
    unread: false,
    message_count: 2,
  },
  {
    id: 6,
    subject: 'Trigonometry Small-Group Clinic',
    category: 'academic',
    class_name: 'O-Level Mathematics',
    student: { id: 206, name: 'Aisha N.' },
    staff: { id: 102, name: 'Ms. Sarah N.' },
    last_message_at: minsAgo(1560),
    last_body: 'Wonderful initiative, Aisha. Bring two past-paper questions you want us to work through together.',
    last_author: 'Ms. Sarah N.',
    starred: true,
    archived: false,
    unread: false,
    message_count: 3,
  },
  {
    id: 7,
    subject: 'Term 3 Mock Exam Timetable Published',
    category: 'announcements',
    class_name: 'O-Level Science',
    student: { id: 202, name: 'Daniel Okello' },
    staff: { id: 102, name: 'Ms. Sarah N.' },
    last_message_at: minsAgo(1800),
    last_body: 'Thank you for sharing early, Ms. Sarah. We have printed the schedule for Daniel and set up his revision timetable.',
    last_author: 'Grace Namukasa',
    starred: false,
    archived: false,
    unread: true,
    message_count: 2,
  },
  {
    id: 8,
    subject: 'Holiday Revision Bootcamp Placement',
    category: 'admissions',
    class_name: 'Holiday Bootcamp',
    student: { id: 207, name: 'Samuel N.' },
    staff: { id: 102, name: 'Ms. Sarah N.' },
    last_message_at: minsAgo(4320),
    last_body: 'Yes, Samuel is confirmed in the Holiday Bootcamp cohort (join code 901 447). His welcome pack will appear under Classes next week.',
    last_author: 'Ms. Sarah N.',
    starred: false,
    archived: false,
    unread: false,
    message_count: 2,
  },
  {
    id: 9,
    subject: 'Term 2 End-of-Term Report Summary',
    category: 'academic',
    class_name: 'Senior 5 Mathematics',
    student: { id: 208, name: 'Grace N.' },
    staff: { id: 102, name: 'Ms. Sarah N.' },
    last_message_at: minsAgo(17280),
    last_body: 'So proud of her progress this term—thank you for the steady support, Ms. Sarah.',
    last_author: 'Grace Namukasa',
    starred: false,
    archived: true,
    unread: false,
    message_count: 2,
  },
];

const SAMPLE_MESSAGES: Readonly<Record<number, readonly SampleMessage[]>> = {
  1: [
    {
      id: 1,
      author: { id: 102, name: 'Ms. Sarah N.' },
      body: 'Mary has been very focused in class this week and is asking great questions. Keep encouraging her!',
      created_at: minsAgo(180),
    },
    {
      id: 2,
      author: { id: 301, name: 'Grace Namukasa' },
      body: 'Thank you! We are practising 10 minutes of mental maths every evening.',
      created_at: minsAgo(90),
    },
    {
      id: 3,
      author: { id: 301, name: 'Grace Namukasa' },
      body: 'She finished the Quadratic Equations worksheet early tonight and asked if she can try the extension problems too!',
      created_at: minsAgo(18),
    },
  ],
  3: [
    {
      id: 31,
      author: { id: 203, name: 'Emmanuel K.' },
      body: 'Hello Ms. Sarah, in Problem Set 2 Q2 I reached 2x² - 3x - 5 = 0. When I split the middle term should I use -5x + 2x?',
      created_at: minsAgo(120),
    },
    {
      id: 32,
      author: { id: 102, name: 'Ms. Sarah N.' },
      body: 'Spot on, Emmanuel! Since 2 × (-5) = -10 and (-5) + 2 = -3, rewrite it as 2x² - 5x + 2x - 5 = 0, then factor by grouping.',
      created_at: minsAgo(75),
    },
    {
      id: 33,
      author: { id: 203, name: 'Emmanuel K.' },
      body: 'That makes complete sense now—I got (2x - 5)(x + 1) = 0 so x = 2.5 or x = -1. Thank you!',
      created_at: minsAgo(42),
    },
  ],
  4: [
    {
      id: 41,
      author: { id: 102, name: 'Ms. Sarah N.' },
      body: 'Hi Grace, reminder that Friday’s O-Level Science practical starts promptly at 10:00 AM. Please bring your lab notebook and graph paper.',
      created_at: minsAgo(300),
    },
    {
      id: 42,
      author: { id: 204, name: 'Grace A.' },
      body: 'Got it Ms. Sarah! Will we be plotting the cooling curve during the live session or submitting the graph afterwards?',
      created_at: minsAgo(125),
    },
  ],
  5: [
    {
      id: 51,
      author: { id: 205, name: 'Peter M.' },
      body: 'Good afternoon Ms. Sarah, my mum asked if Thursday at 4:30 PM is still open for the 15-minute progress check-in.',
      created_at: minsAgo(420),
    },
    {
      id: 52,
      author: { id: 102, name: 'Ms. Sarah N.' },
      body: 'Yes! I have reserved Thursday 4:30–4:45 PM for your family and added the Maple live room link to the calendar.',
      created_at: minsAgo(310),
    },
  ],
  6: [
    {
      id: 61,
      author: { id: 102, name: 'Ms. Sarah N.' },
      body: 'Hi Aisha, I noticed sine and cosine ratios were tricky on the last quiz. I’m running a 25-minute booster clinic tomorrow at 3:30 PM—would love to have you join.',
      created_at: minsAgo(1740),
    },
    {
      id: 62,
      author: { id: 206, name: 'Aisha N.' },
      body: 'Thank you Ms. Sarah! I’ll be there—I already watched the 10-minute refresher video from the intervention pack.',
      created_at: minsAgo(1620),
    },
    {
      id: 63,
      author: { id: 102, name: 'Ms. Sarah N.' },
      body: 'Wonderful initiative, Aisha. Bring two past-paper questions you want us to work through together.',
      created_at: minsAgo(1560),
    },
  ],
  7: [
    {
      id: 71,
      author: { id: 102, name: 'Ms. Sarah N.' },
      body: 'Dear Ms. Namukasa, the Term 3 O-Level Mock Exam timetable is now live in the Library & Schedule tabs. Mathematics Paper 1 is on Monday 19 Oct.',
      created_at: minsAgo(1980),
    },
    {
      id: 72,
      author: { id: 301, name: 'Grace Namukasa' },
      body: 'Thank you for sharing early, Ms. Sarah. We have printed the schedule for Daniel and set up his revision timetable.',
      created_at: minsAgo(1800),
    },
  ],
  8: [
    {
      id: 81,
      author: { id: 301, name: 'Grace Namukasa' },
      body: 'Hello Ms. Sarah, we would like to register Samuel for the January Holiday Bootcamp for Mathematics and Science. Is space still available?',
      created_at: minsAgo(4560),
    },
    {
      id: 82,
      author: { id: 102, name: 'Ms. Sarah N.' },
      body: 'Yes, Samuel is confirmed in the Holiday Bootcamp cohort (join code 901 447). His welcome pack will appear under Classes next week.',
      created_at: minsAgo(4320),
    },
  ],
  9: [
    {
      id: 91,
      author: { id: 102, name: 'Ms. Sarah N.' },
      body: 'Grace closed Term 2 with 88% in Mathematics and strong participation in group problem solving. Ready for Term 3!',
      created_at: minsAgo(17460),
    },
    {
      id: 92,
      author: { id: 301, name: 'Grace Namukasa' },
      body: 'So proud of her progress this term—thank you for the steady support, Ms. Sarah.',
      created_at: minsAgo(17280),
    },
  ],
};

/** The API's lower-secondary scale (api/internal/reports/bands.go), highest first. */
const MARK_BANDS: readonly (readonly [number, string, string])[] = [
  [90, 'A*', 'Outstanding'],
  [80, 'A', 'Excellent'],
  [70, 'B', 'Very Good'],
  [60, 'C', 'Good'],
  [50, 'D', 'Moderate'],
  [40, 'E', 'Basic'],
  [30, 'F', 'Below Average'],
  [0, 'G', 'Ungraded'],
];

/** One subject mark as the API gives it: the total and its grade worked out, never typed in. */
function sampleMark(m: { id: number; student: number; name: string; classId: number; title: string; formative: number; summative: number; remarks: string; by: number }) {
  const total = m.formative + m.summative;
  const [, grade, descriptor] = MARK_BANDS.find(([min]) => total >= min) ?? MARK_BANDS[MARK_BANDS.length - 1];
  return {
    id: m.id,
    student: m.student,
    student_name: m.name,
    assigned_class: m.classId,
    class_title: m.title,
    term: 1,
    term_name: 'Term 3 2026',
    formative_score: m.formative.toFixed(2),
    summative_score: m.summative.toFixed(2),
    total_score: total.toFixed(2),
    grade_letter: grade,
    descriptor,
    teacher_remarks: m.remarks,
    finalized_by: m.by,
    finalized_at: '2026-11-27T10:00:00Z',
  };
}

/** The sample learner's own subject marks: class, title, formative (of 20), summative (of 80), remarks, teacher. */
const MY_MARKS: readonly (readonly [number, string, number, number, string, number])[] = [
  [1, 'Senior 3 Mathematics', 17, 69, 'Strong algebraic reasoning on quadratic equations.', 101],
  [2, 'Senior 3 Biology', 18, 74, 'Clear practical write-up on respiration and gaseous exchange.', 102],
  [3, 'Senior 3 Chemistry', 15, 63, 'Accurate titration work; review balancing ionic equations.', 103],
  [4, 'Senior 3 Physics', 14, 57, 'Good motion graphs; show full SI unit conversions.', 104],
];

/** One class's learners' marks: learner, name, formative, summative, remarks. */
const CLASS_MARKS: readonly (readonly [number, string, number, number, string])[] = [
  [201, 'Mary N.', 16, 70, 'Careful working; keep checking units.'],
  [202, 'Daniel Okello', 17, 69, 'Strong algebraic reasoning on quadratic equations.'],
  [203, 'Emmanuel K.', 13, 52, 'Factorises well; practise word problems.'],
];

/** Replies sent in this visit of a design build, by conversation, so a sent message stays on screen. */
const sentReplies = new Map<number, readonly SampleMessage[]>();

/** Per-thread state overrides (starred, archived, read) in this visit of a design build. */
const threadStateOverrides = new Map<number, { starred?: boolean; archived?: boolean; last_read_at?: string }>();

/** Conversations started in this visit of a design build, newest first. */
let startedThreads: readonly SampleSummary[] = [];

const SAMPLE_STAFF: Readonly<Record<number, string>> = { 102: 'Ms. Sarah N.', 104: 'Dr. James Mukasa', 105: 'Mr. Mugisha' };

/** Starts a conversation from the New conversation form, with its first message, and returns its id. */
function startSampleThread(sent: {
  student?: number;
  staff?: number;
  subject?: string;
  category?: 'academic' | 'admissions' | 'events' | 'announcements';
  body?: string;
}): number {
  const me = getActiveDemoAccount().me;
  const id = 100 + startedThreads.length + 1;
  const recipient = SAMPLE_RECIPIENTS.find((r) => r.id === sent.student);
  const child = SHARED_CHILDREN.find((c) => c.user_id === sent.student);
  const studentId = recipient?.id ?? child?.user_id ?? SAMPLE_RECIPIENTS[0].id;
  const studentName = recipient?.name ?? child?.full_name ?? SAMPLE_RECIPIENTS[0].name;
  const staffId = sent.staff ?? 102;
  const first: SampleMessage = { id: Date.now(), author: { id: me.id, name: me.full_name }, body: sent.body ?? '', created_at: new Date().toISOString() };
  const summary: SampleSummary = {
    id,
    subject: sent.subject || 'New conversation',
    category: sent.category ?? 'academic',
    class_name: recipient?.class_name ?? 'O-Level Mathematics',
    student: { id: studentId, name: studentName },
    staff: { id: staffId, name: SAMPLE_STAFF[staffId] ?? me.full_name },
    last_message_at: first.created_at,
    last_body: first.body,
    last_author: me.full_name,
    starred: false,
    archived: false,
    unread: false,
    message_count: 1,
  };
  startedThreads = [summary, ...startedThreads];
  sentReplies.set(id, [first]);
  return id;
}

function sampleThread(id: number) {
  const head = [...startedThreads, ...SAMPLE_THREADS].find((t) => t.id === id) ?? SAMPLE_THREADS[0];
  const ov = threadStateOverrides.get(head.id);
  const nowIso = new Date().toISOString();
  threadStateOverrides.set(head.id, { ...ov, last_read_at: nowIso });
  return {
    id: head.id,
    subject: head.subject,
    category: head.category,
    class_name: head.class_name,
    student: head.student,
    staff: head.staff,
    can_reply: true,
    starred: ov?.starred ?? head.starred,
    archived: ov?.archived ?? head.archived,
    last_read_at: nowIso,
    messages: [...(SAMPLE_MESSAGES[head.id] ?? []), ...(sentReplies.get(head.id) ?? [])],
  };
}

function withLatestReply(t: SampleSummary) {
  const extra = sentReplies.get(t.id) ?? [];
  const latest = extra.at(-1);
  const ov = threadStateOverrides.get(t.id);
  const starred = ov?.starred ?? t.starred;
  const archived = ov?.archived ?? t.archived;
  const unread = ov?.last_read_at ? false : latest ? false : t.unread;
  return {
    ...t,
    ...(latest ? { last_message_at: latest.created_at, last_body: latest.body, last_author: latest.author.name } : {}),
    starred,
    archived,
    unread,
    last_read_at: ov?.last_read_at,
    message_count: t.message_count + extra.length,
  };
}

function listResponse(results: readonly unknown[]): Response {
  return jsonResponse({
    count: results.length,
    next: null,
    previous: null,
    results,
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Fallback API responder for design builds (EXPO_PUBLIC_MOCK_DATA=true) when
 * testing with dummy accounts without the Go backend running.
 */
export async function mockApiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
  const parsed = new URL(url, 'http://localhost:8080');
  const path = parsed.pathname;
  const me = getActiveDemoAccount().me;
  const application = await teacherApplicationResponse(input, init, parsed, method, { user: me.id, fullName: me.full_name, email: me.email });
  if (application) return application;
  const subjects = subjectLibraryResponse(path, method, method === 'GET' ? null : await bodyOf(input, init));
  if (subjects) return subjects;

  if (path === '/api/v1/auth/token/' || path === '/api/v1/auth/token/refresh/') {
    try {
      const raw = init?.body ? String(init.body) : '';
      if (raw) {
        const parsedBody = JSON.parse(raw) as { email?: string };
        if (parsedBody.email) setActiveDemoByEmail(parsedBody.email);
      }
    } catch {
      // Ignore body parse errors
    }
    return jsonResponse({
      access: 'mock-demo-access-token',
      refresh: 'mock-demo-refresh-token',
    });
  }
  if (/^\/api\/v1\/curriculum\/alignment\/levels\/\d+\/$/.test(path) && method === 'GET') {
    return jsonResponse(alignmentLevel);
  }
  if (path === '/api/v1/command/settlements/' && method === 'GET') {
    return jsonResponse(settlements);
  }
  if (path === '/api/v1/auth/logout/') {
    return jsonResponse({ ok: true });
  }
  if (path === '/api/v1/auth/me/') {
    return jsonResponse(getActiveDemoAccount().me);
  }
  if (path === '/api/v1/inbox/summary/') {
    const unread = activeDemoKey === 'student' ? learnerInbox().filter((n) => n.read_at === null).length : 3;
    return jsonResponse({ unread });
  }
  if (path === '/api/v1/inbox/') {
    return listResponse(activeDemoKey === 'student' ? learnerInbox() : SAMPLE_INBOX);
  }
  if (path.startsWith('/api/v1/inbox/')) {
    return jsonResponse({ ok: true });
  }
  if (path === '/api/v1/classes/') {
    return listResponse(MOCK_CLASSES);
  }
  if (path.match(/^\/api\/v1\/classes\/\d+\/roster\/$/)) {
    const id = Number(path.split('/')[4]);
    return jsonResponse({
      class: { ...(MOCK_CLASSES.find((c) => c.id === id) ?? MOCK_CLASSES[0]) },
      students: [
        {
          enrollment: 1,
          student: 201,
          student_name: 'Mary N.',
          enrolled_at: '2026-01-12T08:00:00Z',
        },
        {
          enrollment: 2,
          student: 202,
          student_name: 'Daniel O.',
          enrolled_at: '2026-01-12T08:00:00Z',
        },
        {
          enrollment: 3,
          student: 203,
          student_name: 'Grace N.',
          enrolled_at: '2026-01-12T08:00:00Z',
        },
        {
          enrollment: 4,
          student: 204,
          student_name: 'Samuel N.',
          enrolled_at: '2026-01-12T08:00:00Z',
        },
      ],
    });
  }
  if (path === '/api/v1/scheduling/timetable/') {
    return listResponse([
      {
        id: 1,
        day_of_week: 0, // Monday: the timetable API counts Monday as 0
        start_time: '09:00',
        end_time: '10:00',
        class_id: 1,
        class_title: 'O-Level Mathematics',
        room_name: 'Live Room A1',
        teacher_name: 'Sarah N.',
      },
      {
        id: 2,
        day_of_week: 0, // Monday: the timetable API counts Monday as 0
        start_time: '10:30',
        end_time: '11:30',
        class_id: 2,
        class_title: 'O-Level Science',
        room_name: 'Science Lab 2',
        teacher_name: 'Mr. Mugisha',
      },
      {
        id: 3,
        day_of_week: 0, // Monday: the timetable API counts Monday as 0
        start_time: '15:00',
        end_time: '16:00',
        class_id: 3,
        class_title: 'Senior 5 Mathematics',
        room_name: 'Live Studio B',
        teacher_name: 'Sarah N.',
      },
    ]);
  }
  if (path === '/api/v1/lessons/lesson/') {
    return listResponse([
      {
        id: 1,
        title: 'Quadratic Equations – Solving by Factorization',
        access_mode: 'published',
        scheduled_at: '2026-11-02T12:00:00Z',
        published_at: '2026-10-25T09:00:00Z',
        created_at: '2026-10-20T09:00:00Z',
        parent_class: 1,
        creator: 102,
      },
      {
        id: 2,
        title: 'Fractions and Decimals Mastery',
        access_mode: 'published',
        scheduled_at: '2026-11-03T09:00:00Z',
        published_at: '2026-10-26T09:00:00Z',
        created_at: '2026-10-21T09:00:00Z',
        parent_class: 4,
        creator: 102,
      },
      {
        id: 3,
        title: 'Investigating Soil Types & Conservation',
        access_mode: 'published',
        scheduled_at: '2026-11-04T11:00:00Z',
        published_at: '2026-10-26T09:00:00Z',
        created_at: '2026-10-22T09:00:00Z',
        parent_class: 2,
        creator: 102,
      },
    ]);
  }
  if (path === '/api/v1/live-sessions/live-session/') {
    return listResponse([
      {
        id: 1,
        title: 'Mathematics Live Class',
        scheduled_start: '2026-11-02T15:00:00Z',
        duration_minutes: 60,
        status: 'scheduled',
        host_class: 1,
        join_url: 'https://live.maple.school/maths-s2',
      },
      {
        id: 2,
        title: 'Science Revision Clinic',
        scheduled_start: '2026-11-03T10:00:00Z',
        duration_minutes: 60,
        status: 'scheduled',
        host_class: 2,
        join_url: 'https://live.maple.school/sci-s2',
      },
    ]);
  }
  if (path === '/api/v1/assessments/assessment/') {
    return listResponse([
      {
        id: 1,
        title: 'Quadratic Equations – Problem Set 2',
        instructions: 'Solve the quadratic equations showing full working.',
        type: 'assignment',
        due_at: '2026-10-31T23:59:00Z',
        max_score: '100.00',
        parent_class: 1,
        is_published: true,
        source: 'manual_school_test',
        created_at: '2026-10-20T08:00:00Z',
        created_by: 5,
        questions: [],
      },
      {
        id: 2,
        title: 'Algebra Worksheet',
        instructions: 'Complete questions 1–10 on linear and quadratic expressions.',
        type: 'assignment',
        due_at: '2026-10-28T23:59:00Z',
        max_score: '100.00',
        // A colleague's class: the teacher's own Assignments page shows only the four cards its design shows.
        parent_class: 4,
        is_published: true,
        source: 'manual_school_test',
        created_at: '2026-10-20T08:00:00Z',
        created_by: 5,
        questions: [],
      },
      {
        id: 3,
        title: 'Science Lab Report',
        instructions: 'Write up your findings on soil permeability.',
        type: 'assignment',
        due_at: '2026-10-29T23:59:00Z',
        max_score: '100.00',
        // A colleague's class: the teacher's own Assignments page shows only the four cards its design shows.
        parent_class: 4,
        is_published: true,
        source: 'manual_school_test',
        created_at: '2026-10-20T08:00:00Z',
        created_by: 5,
        questions: [],
      },
    ]);
  }
  if (path.match(/^\/api\/v1\/assessments\/assessment\/\d+\/$/)) {
    return jsonResponse({
      id: 1,
      title: 'Quadratic Equations – Problem Set 2',
      instructions: 'Solve the quadratic equations showing full working.',
      type: 'assignment',
      due_at: '2026-10-31T23:59:00Z',
      max_score: '100.00',
      parent_class: 1,
      is_published: true,
      source: 'manual_school_test',
      created_at: '2026-10-20T08:00:00Z',
      created_by: 5,
      questions: [],
    });
  }
  if (path === '/api/v1/assessments/submission/') {
    return listResponse([
      {
        id: 1,
        assessment: 1,
        student: 202,
        student_name: 'Daniel Okello',
        submitted_at: '2026-10-28T09:52:00Z',
        status: 'submitted',
        text_Entry: 'Solved all 5 quadratic equations.',
      },
      {
        id: 2,
        assessment: 2,
        student: 201,
        student_name: 'Mary N.',
        submitted_at: '2026-10-28T08:03:00Z',
        status: 'graded',
        text_Entry: 'Completed worksheet.',
      },
    ]);
  }
  if (path === '/api/v1/grading/records/') {
    return listResponse([
      {
        id: 1,
        submission: 2,
        score: '92',
        max_score: '100',
        feedback: 'Excellent factorization steps!',
        graded_at: '2026-10-28T11:00:00Z',
      },
    ]);
  }
  if (path === '/api/v1/grading/reports/') {
    return listResponse([
      {
        id: 1,
        student: 201,
        student_name: 'Mary N.',
        class_id: 4,
        class_title: 'Primary 6 Mathematics',
        term_name: 'Term 3 2026',
        overall_score: '89.0',
        overall_grade_letter: 'A',
        teacher_comment: 'Mary has been very focused in class this week and is asking great questions.',
        headteacher_comment: 'Exemplary progress.',
        is_published: true,
      },
      {
        id: 2,
        student: 202,
        student_name: 'Daniel O.',
        class_id: 1,
        class_title: 'Senior 2 O-Level',
        term_name: 'Term 3 2026',
        overall_score: '86.0',
        overall_grade_letter: 'A',
        teacher_comment: 'Daniel shows strong analytical thinking in Algebra.',
        headteacher_comment: 'Keep up the strong effort.',
        is_published: true,
      },
    ]);
  }
  if (path.match(/^\/api\/v1\/grading\/reports\/\d+\/$/)) {
    const subject = (id: number, title: string, formative: string, summative: string, total: string, grade: string, remarks: string) => ({
      id,
      student: 201,
      student_name: 'Mary N.',
      assigned_class: 4,
      class_title: title,
      term: 3,
      term_name: 'Term 3 2026',
      formative_score: formative,
      summative_score: summative,
      total_score: total,
      grade_letter: grade,
      descriptor: null,
      teacher_remarks: remarks,
      finalized_by: 102,
      finalized_at: '2026-11-28T10:00:00Z',
    });
    return jsonResponse({
      id: 1,
      institution: 1,
      student: 201,
      student_name: 'Mary N.',
      term: 3,
      term_name: 'Term 3 2026',
      overall_score: '89.00',
      overall_grade_letter: 'A',
      promotion_status: 'Promoted to Primary 7',
      class_teacher_remarks: 'Mary has been very focused in class this term and is asking great questions.',
      headteacher_remarks: 'Exemplary progress across all subjects.',
      is_published: true,
      published_at: '2026-11-29T08:00:00Z',
      generated_at: '2026-11-28T16:00:00Z',
      subjects: [
        subject(1, 'Mathematics', '34.00', '52.00', '86.00', 'A', 'Strong improvement in fractions.'),
        subject(2, 'English', '31.00', '51.00', '82.00', 'A', 'Clear reading comprehension.'),
        subject(3, 'Integrated Science', '30.00', '48.00', '78.00', 'B', 'Active in lab sessions.'),
        subject(4, 'Social Studies', '36.00', '55.00', '91.00', 'A', 'Top of the class.'),
      ],
    });
  }
  if (path === '/api/v1/grading/subjects/') {
    const classId = Number(parsed.searchParams.get('class'));
    if (Number.isInteger(classId) && classId > 0) {
      return listResponse(
        CLASS_MARKS.map(([student, name, formative, summative, remarks], i) =>
          sampleMark({ id: 100 + i, student, name, classId, title: 'Senior 3 Mathematics', formative, summative, remarks, by: 101 }),
        ),
      );
    }
    return listResponse(
      MY_MARKS.map(([classId, title, formative, summative, remarks, by], i) =>
        sampleMark({ id: i + 1, student: 202, name: 'Daniel Okello', classId, title, formative, summative, remarks, by }),
      ),
    );
  }
  if (path === '/api/v1/finance/summary/') {
    return jsonResponse({
      // The same totals as the Fees & Finance sample (mock/school-admin.ts).
      school: 1,
      term: 1,
      currency: 'UGX',
      billed_minor: 237_948_718,
      collected_minor: 185_600_000,
      outstanding_minor: 41_200_000,
      pending_payments: 3,
    });
  }
  // Money is in the API's minor units, which for UGX are whole shillings (openapi FeeItem.amount_minor).
  if (path === '/api/v1/finance/invoices/') {
    const invoice = (
      id: number,
      number: string,
      student: number,
      name: string,
      total: number,
      paid: number,
      status: string,
      due: string,
      lines: [string, number][],
    ) => ({
      id,
      school: 1,
      student,
      student_name: name,
      term: 3,
      class: 4,
      number,
      currency: 'UGX',
      total_minor: total,
      paid_minor: paid,
      credited_minor: 0,
      balance_minor: total - paid,
      status,
      due_date: due,
      created_at: '2026-09-01T08:00:00Z',
      voided_at: null,
      lines: lines.map(([description, amount], i) => ({
        id: id * 10 + i,
        fee_item: i + 1,
        description,
        amount_minor: amount,
      })),
    });
    return listResponse([
      invoice(1, 'INV-2026-00458', 201, 'Mary N.', 570000, 570000, 'paid', '2026-10-15', [
        ['Term 3 tuition', 450000],
        ['Science & virtual lab pack', 120000],
      ]),
      // Daniel's lines and payments follow the Fees & learning progress mockup (Edwin, 18 Dec 2026).
      invoice(2, 'INV-2026-00492', 202, 'Daniel O.', 650000, 400000, 'partially_paid', '2026-11-15', [
        ['Tuition', 500000],
        ['Learning materials', 100000],
        ['Activities', 50000],
      ]),
      invoice(3, 'INV-2026-00511', 203, 'Grace N.', 450000, 0, 'issued', '2026-11-30', [['Term 3 tuition', 450000]]),
    ]);
  }
  if (path === '/api/v1/finance/invoices/2/payments/') {
    const paid = (id: number, method: string, amount: number, at: string, receipt: string) => ({
      id,
      school: 1,
      school_name: 'Kampala Hill School',
      student: 202,
      student_name: 'Daniel O.',
      invoice: 2,
      invoice_number: 'INV-2026-00492',
      amount_minor: amount,
      currency: 'UGX',
      method,
      status: 'successful',
      receipt_number: receipt,
      created_at: at,
      completed_at: at,
    });
    return listResponse([
      paid(22, 'mtn_momo', 150000, '2026-11-10T07:00:00Z', 'RCT-2026-00218'),
      paid(21, 'airtel_money', 250000, '2026-10-15T07:00:00Z', 'RCT-2026-00117'),
    ]);
  }
  if (path === '/api/v1/finance/fee-items/') {
    return listResponse([
      {
        id: 1,
        school: 1,
        name: 'Term 3 tuition',
        amount_minor: 450000,
        currency: 'UGX',
        term: 3,
        class_level: null,
        created_at: '2026-08-20T08:00:00Z',
      },
      {
        id: 2,
        school: 1,
        name: 'Science & virtual lab pack',
        amount_minor: 120000,
        currency: 'UGX',
        term: 3,
        class_level: 2,
        created_at: '2026-08-20T08:00:00Z',
      },
      // The fees design's own Activity Fee: the seed bills Daniel's Activities line with it.
      {
        id: 3,
        school: 1,
        name: 'Activity Fee',
        amount_minor: 50000,
        currency: 'UGX',
        term: 3,
        class_level: null,
        created_at: '2026-08-20T08:00:00Z',
      },
    ]);
  }
  if (path === '/api/v1/library/items/' || path === '/api/v1/library/assigned/' || path === '/api/v1/library/continue/') {
    return listResponse([
      {
        id: 1,
        title: 'Our Environment',
        subject_name: 'Social Studies',
        class_level_name: 'Senior 2',
        kind: 'book',
        progress_percent: 68,
        url: 'https://maple.school/library/our-environment.pdf',
      },
      {
        id: 2,
        title: 'Fractions and Decimals',
        subject_name: 'Mathematics',
        class_level_name: 'Primary 6',
        kind: 'book',
        progress_percent: 68,
        url: 'https://maple.school/library/fractions.pdf',
      },
      {
        id: 3,
        title: 'Basic Algebra',
        subject_name: 'Mathematics',
        class_level_name: 'Senior 2',
        kind: 'book',
        progress_percent: 45,
        url: 'https://maple.school/library/basic-algebra.pdf',
      },
    ]);
  }
  if (path === '/api/v1/messages/threads/' && method === 'POST') {
    const raw = init?.body ? String(init.body) : input instanceof Request ? await input.clone().text() : '';
    const sent = JSON.parse(raw || '{}') as {
      student?: number;
      staff?: number;
      subject?: string;
      category?: 'academic' | 'admissions' | 'events' | 'announcements';
      body?: string;
    };
    return jsonResponse(sampleThread(startSampleThread(sent)), 201);
  }
  if (path === '/api/v1/messages/threads/') {
    // Daniel has no conversations in the design database; the samples are the parents' and teachers'.
    if (activeDemoKey === 'student') return listResponse([]);
    return listResponse([...startedThreads, ...SAMPLE_THREADS].map(withLatestReply));
  }
  const stateMatch = /^\/api\/v1\/messages\/threads\/(\d+)\/state\/$/.exec(path);
  if (stateMatch && method === 'PATCH') {
    const id = Number(stateMatch[1]);
    const head = [...startedThreads, ...SAMPLE_THREADS].find((t) => t.id === id) ?? SAMPLE_THREADS[0];
    const raw = init?.body ? String(init.body) : input instanceof Request ? await input.clone().text() : '';
    const body = JSON.parse(raw || '{}') as { starred?: boolean; archived?: boolean; mark_read?: boolean };
    const prev = threadStateOverrides.get(id) ?? {};
    const next = {
      starred: body.starred ?? prev.starred ?? head.starred,
      archived: body.archived ?? prev.archived ?? head.archived,
      last_read_at: body.mark_read ? new Date().toISOString() : prev.last_read_at,
    };
    threadStateOverrides.set(id, next);
    return jsonResponse({ thread_id: id, ...next });
  }
  const reply = /^\/api\/v1\/messages\/threads\/(\d+)\/messages\/$/.exec(path);
  if (reply && method === 'POST') {
    const id = Number(reply[1]);
    const me = getActiveDemoAccount().me;
    // openapi-fetch sends a Request with the body inside it rather than in init.
    const raw = init?.body ? String(init.body) : input instanceof Request ? await input.clone().text() : '';
    const body = (JSON.parse(raw || '{}') as { body?: string }).body ?? '';
    const sent = { id: Date.now(), author: { id: me.id, name: me.full_name }, body, created_at: new Date().toISOString() };
    sentReplies.set(id, [...(sentReplies.get(id) ?? []), sent]);
    return jsonResponse(sampleThread(id), 201);
  }
  if (path.match(/^\/api\/v1\/messages\/threads\/\d+\/$/)) {
    return jsonResponse(sampleThread(Number(path.split('/')[5]) || 1));
  }
  if (path === '/api/v1/messages/contacts/') {
    return listResponse([
      { id: 102, name: 'Ms. Sarah N.', role: 'Mathematics teacher' },
      { id: 104, name: 'Dr. James Mukasa', role: 'Headteacher' },
    ]);
  }
  if (path === '/api/v1/messages/recipients/') {
    return listResponse(SAMPLE_RECIPIENTS);
  }
  // A resource's review, the Coverage Centre and content development read the Go API's live records, which have no
  // sample here: a design build answers "not found" so those views show their error line instead of misreading an empty list.
  if (method === 'GET' && ['/api/v1/curriculum/coverage/', '/api/v1/curriculum/content-queue/', '/api/v1/curriculum/book-plans/', '/api/v1/curriculum/alignment/items/', '/api/v1/curriculum/alignment/papers/'].some((p) => path.startsWith(p))) {
    return jsonResponse({ detail: 'This needs the Go API; the design build has no sample of it.' }, 404);
  }
  if (path.startsWith('/api/v1/curriculum/programmes/')) {
    // The real programme shape: tracks → levels → classes → subjects, plus the track's rules.
    const subject = (id: number, code: string, name: string, compulsory = true) => ({ id, code, name, compulsory });
    const primary = [
      subject(1, 'ENG', 'English'),
      subject(2, 'MTC', 'Mathematics'),
      subject(3, 'SCI', 'Integrated Science'),
      subject(4, 'SST', 'Social Studies'),
      subject(5, 'RE', 'Religious Education', false),
    ];
    const lower = [
      subject(11, 'ENG', 'English'),
      subject(12, 'MTC', 'Mathematics'),
      subject(13, 'BIO', 'Biology'),
      subject(14, 'CHE', 'Chemistry'),
      subject(15, 'PHY', 'Physics'),
      subject(16, 'GEO', 'Geography'),
      subject(17, 'HIS', 'History & Political Education'),
      subject(18, 'ICT', 'ICT', false),
      subject(19, 'AGR', 'Agriculture', false),
    ];
    const cls = (id: number, name: string, grade: number, subjects: ReturnType<typeof subject>[]) => ({ id, name, grade, subjects });
    return jsonResponse({
      country: 'UG',
      tracks: [
        {
          id: 1,
          name: 'Uganda CBC',
          rules: [
            {
              key: 'ple',
              kind: 'exam',
              classes: ['P7'],
              note: 'Primary Leaving Examination in English, Mathematics, Science and Social Studies.',
            },
            {
              key: 'uce',
              kind: 'exam',
              classes: ['S4'],
              note: 'Uganda Certificate of Education: at least 8 subjects, 7 compulsory.',
            },
            {
              key: 'electives',
              kind: 'elective_limit',
              classes: ['S3', 'S4'],
              note: 'Choose 1–2 electives from ICT, Agriculture, Art or a language.',
            },
            {
              key: 'competency',
              kind: 'approach',
              classes: ['S1', 'S2', 'S3', 'S4'],
              note: 'Competency-based: projects and activities of integration count towards the final grade.',
            },
          ],
          levels: [
            {
              id: 1,
              name: 'Upper Primary',
              classes: [cls(5, 'P5', 5, primary), cls(6, 'P6', 6, primary), cls(7, 'P7', 7, primary)],
            },
            {
              id: 2,
              name: 'Lower Secondary',
              classes: [cls(8, 'S1', 8, lower), cls(9, 'S2', 9, lower), cls(10, 'S3', 10, lower), cls(11, 'S4', 11, lower)],
            },
          ],
        },
      ],
    });
  }
  if (path === '/api/v1/attendance/daily/') {
    return listResponse([
      {
        id: 1,
        student: 201,
        student_name: 'Mary N.',
        class_id: 4,
        date: '2026-10-26',
        status: 'present',
        note: 'Active in live class',
      },
      {
        id: 2,
        student: 202,
        student_name: 'Daniel O.',
        class_id: 1,
        date: '2026-10-26',
        status: 'present',
        note: 'Completed warm-up quiz',
      },
      {
        id: 3,
        student: 203,
        student_name: 'Grace N.',
        class_id: 4,
        date: '2026-10-26',
        status: 'present',
        note: '',
      },
      {
        id: 4,
        student: 204,
        student_name: 'Samuel N.',
        class_id: 1,
        date: '2026-10-26',
        status: 'late',
        note: 'Joined 8 mins after start',
      },
    ]);
  }
  if (path.match(/^\/api\/v1\/insights\/classes\/\d+\/learners\/$/)) {
    const id = Number(path.split('/')[5]);
    const cls = MOCK_CLASSES.find((c) => c.id === id) ?? MOCK_CLASSES[0];
    const learner = (
      sid: number,
      name: string,
      level: 'high' | 'medium' | 'ok',
      reasons: string[],
      attended: number,
      done: number,
      avg: number,
    ) => ({
      student: { id: sid, name },
      level,
      reasons,
      days_marked: 20,
      days_attended: attended,
      work_set: 8,
      work_done: done,
      average_pct: avg,
      last_intervention_at: level === 'ok' ? null : '2026-10-26T11:00:00Z',
    });
    return jsonResponse({
      class: { id: cls.id, name: cls.title },
      learners: [
        learner(204, 'Samuel N.', 'high', ['Attendance below 85%', 'Two pieces of work missing'], 17, 6, 68),
        learner(202, 'Daniel O.', 'medium', ['One piece of work missing'], 18, 7, 74),
        learner(201, 'Mary N.', 'ok', [], 19, 8, 89),
        learner(203, 'Grace N.', 'ok', [], 19, 8, 88),
      ],
    });
  }
  if (path === '/api/v1/insights/interventions/') {
    return listResponse([
      {
        id: 1,
        student: 202,
        student_name: 'Daniel O.',
        kind: 'academic',
        note: 'Sent Trigonometry & Equations Intervention Pack (remedial video + 5 practice questions).',
        created_at: '2026-10-26T11:00:00Z',
        author_name: 'Sarah N.',
      },
    ]);
  }
  if (method !== 'GET') {
    return jsonResponse({ id: Date.now(), ok: true, status: 'ok' });
  }
  return listResponse([]);
}
