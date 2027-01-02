/**
 * Sample data for the teacher's Study Squads page, from Edwin's specification and five mockups of 24 Dec 2026: the
 * class's squads, what waits for a moderator, the squads' group work, a live session and the activity log. The names,
 * times and figures are the mockups' own. The log's first seven events are drawn; the rest make up its 42.
 */
import { photos } from './photos';
import { markingWorkspace } from './teacher-marking';
import { squadLibrary, squadRooms } from './teacher-squad-rooms';

const a = (n: string): number => photos.activity[n];
const f = (n: string): number => photos.squadRoom[n];

const PEOPLE = {
  daniel: { name: 'Daniel O.', face: photos.roles['daniel'] },
  amina: { name: 'Amina N.', face: a('face-amina') },
  joel: { name: 'Joel K.', face: a('face-joel') },
  grace: { name: 'Grace N.', face: photos.teacherHome.grace },
  samuel: { name: 'Samuel O.', face: f('face-michael') },
  ruth: { name: 'Ruth A.', face: f('face-grace') },
  brian: { name: 'Brian S.', face: f('face-james') },
} as const;
/** Each member's own record in the class list. */
const FULL: Readonly<Record<keyof typeof PEOPLE, string>> = { daniel: 'Daniel Okello', amina: 'Amina Nakato', joel: 'Joel Kiggundu', grace: 'Grace Nakato', samuel: 'Samuel Ouma', ruth: 'Ruth Akello', brian: 'Brian Ssemakula' };
const { daniel, amina, joel, grace, samuel, ruth, brian } = PEOPLE;

const teacher = { name: 'Mr Daniel Kato', short: 'Daniel Kato', face: a('face-kato') };

const READY = { classActive: true, learnersVerified: true, moderator: teacher.name, rulesSet: true, reporting: true, serverModeration: true, permissions: true } as const;

const SQUADS = [
  { id: 'business-arithmetic', name: 'Business Arithmetic', topic: 'Profit and loss', mark: 'calculator', members: [daniel, amina, joel, grace, samuel], chat: 'open', setup: READY },
  { id: 'algebra-lab', name: 'Algebra Lab', topic: 'Linear equations', mark: 'algebra', members: [grace, joel, amina, brian], chat: 'paused', setup: READY },
  { id: 'geometry-circle', name: 'Geometry Circle', topic: 'Angles', mark: 'geometry', members: [samuel, ruth, joel, amina, brian], chat: 'closed', setup: { ...READY, moderator: '' } },
  { id: 'number-sense', name: 'Number Sense', topic: 'Fractions', mark: 'fraction', members: [brian, daniel, ruth, grace, samuel], chat: 'open', setup: READY },
  { id: 'data-explorers', name: 'Data Explorers', topic: 'Statistics', mark: 'chart', members: [joel, grace, daniel, ruth], chat: 'open', setup: READY },
] as const;

const CASES = [
  {
    id: 'case-1',
    kind: 'report',
    squad: 'algebra-lab',
    about: 'Unkind language',
    ago: '4 min ago',
    thread: [
      { id: 1, by: brian, time: '3:06 PM', text: 'Solve 2x + 6 = 14. What do you do first?', reported: false },
      { id: 2, by: grace, time: '3:10 PM', text: 'Why do we subtract 6 from both sides?', reported: false },
      { id: 3, by: joel, time: '3:11 PM', text: 'That’s so easy. Stop asking silly questions.', reported: true },
      { id: 4, by: amina, time: '3:12 PM', text: 'It keeps the equation balanced. I can show you.', reported: false },
    ],
  },
  {
    id: 'case-2',
    kind: 'link',
    squad: 'business-arithmetic',
    about: 'External link',
    ago: '12 min ago',
    thread: [
      { id: 5, by: amina, time: '3:01 PM', text: 'How do we know the price of beans this week?', reported: false },
      { id: 6, by: daniel, time: '3:04 PM', text: 'This page lists market prices: prices.example.org/kampala', reported: true },
    ],
  },
  {
    id: 'case-3',
    kind: 'file',
    squad: 'data-explorers',
    about: 'Worksheet.pdf',
    ago: '25 min ago',
    thread: [
      { id: 7, by: ruth, time: '2:48 PM', text: 'Has anyone drawn the bar chart for the survey?', reported: false },
      { id: 8, by: grace, time: '2:51 PM', text: 'I used this worksheet: Worksheet.pdf', reported: true },
    ],
  },
] as const;

const TASKS = [
  {
    id: 'school-business',
    title: 'Starting a School Business',
    squad: 'business-arithmetic',
    mark: 'calculator',
    status: 'submitted',
    due: '2026-12-28',
    brief: 'Compare the costs of selling maize and beans. Submit one recommendation with supporting calculations.',
    file: 'Business proposal.pdf',
    parts: [
      { by: daniel, role: 'Coordinator', evidence: 'Project plan' },
      { by: amina, role: 'Researcher', evidence: 'Price survey' },
      { by: joel, role: 'Analyst', evidence: 'Cost comparison' },
      { by: grace, role: 'Presenter', evidence: 'Summary' },
      { by: samuel, role: 'Reviewer', evidence: '' },
    ],
  },
  {
    id: 'linear-equations',
    title: 'Linear equations',
    squad: 'algebra-lab',
    mark: 'algebra',
    status: 'in_progress',
    due: '2026-12-29',
    brief: 'Write and solve three equations from situations at your school. Explain each step to a learner who missed the lesson.',
    file: '',
    parts: [
      { by: grace, role: 'Coordinator', evidence: 'Three situations' },
      { by: joel, role: 'Analyst', evidence: '' },
      { by: amina, role: 'Presenter', evidence: 'Worked steps' },
      { by: brian, role: 'Reviewer', evidence: '' },
    ],
  },
  {
    id: 'school-garden',
    title: 'School garden layout',
    squad: 'geometry-circle',
    mark: 'layout',
    status: 'in_progress',
    due: '2026-12-30',
    brief: 'Draw a plan of a school garden with four beds. Measure and label every angle.',
    file: '',
    parts: [
      { by: samuel, role: 'Coordinator', evidence: 'Sketch plan' },
      { by: ruth, role: 'Researcher', evidence: '' },
      { by: joel, role: 'Analyst', evidence: '' },
      { by: amina, role: 'Presenter', evidence: '' },
      { by: brian, role: 'Reviewer', evidence: '' },
    ],
  },
  {
    id: 'class-survey',
    title: 'Class survey',
    squad: 'data-explorers',
    mark: 'survey',
    status: 'draft',
    due: '',
    brief: 'Ask thirty learners how they travel to school. Show the answers in a table and a chart.',
    file: '',
    parts: [],
  },
] as const;

const LIVE = {
  title: 'Comparing business choices',
  squad: 'business-arithmetic',
  clock: '18:42',
  pinned: 'Which option earns more if transport costs rise?',
  task: 'school-business',
  people: [
    { by: { name: teacher.name, face: teacher.face }, picture: photos.squadLive.teacher, host: true, muted: false, speaking: false, hand: false },
    { by: amina, picture: photos.squadLive.amina, host: false, muted: false, speaking: true, hand: false },
    { by: joel, picture: photos.squadLive.joel, host: false, muted: true, speaking: false, hand: true },
    { by: grace, picture: photos.squadLive.grace, host: false, muted: true, speaking: false, hand: false },
    { by: daniel, picture: photos.squadLive.daniel, host: false, muted: true, speaking: false, hand: false },
    { by: samuel, picture: null, host: false, muted: true, speaking: false, hand: false },
  ],
  messages: [
    { id: 1, by: { name: teacher.name, face: teacher.face }, teacher: true, time: '10:24', text: 'What changes when bean transport rises to UGX 15,000 per bag?', file: '' },
    { id: 2, by: amina, teacher: false, time: '10:26', text: 'The total cost goes up to UGX 345,000.', file: '' },
    { id: 3, by: joel, teacher: false, time: '10:27', text: 'I got UGX 45,000 profit. Can I share my working?', file: 'Calculations.pdf' },
    { id: 4, by: grace, teacher: false, time: '10:29', text: 'Maize still earns UGX 60,000.', file: '' },
  ],
} as const;

type LogKind = 'session_ended' | 'file_shared' | 'chat_paused' | 'chat_opened' | 'task_submitted' | 'member_added' | 'task_assigned' | 'squad_created';
type LogRow = readonly [at: string, kind: LogKind, squad: string, by: 'teacher' | keyof typeof PEOPLE];

/** The seven events the mockup draws, newest first. */
const DRAWN: readonly LogRow[] = [
  ['2026-12-24T10:45', 'session_ended', 'business-arithmetic', 'teacher'],
  ['2026-12-24T10:32', 'file_shared', 'business-arithmetic', 'joel'],
  ['2026-12-24T10:18', 'chat_paused', 'algebra-lab', 'teacher'],
  ['2026-12-24T10:05', 'task_submitted', 'data-explorers', 'grace'],
  ['2026-12-24T09:40', 'member_added', 'number-sense', 'teacher'],
  ['2026-12-23T16:20', 'task_assigned', 'geometry-circle', 'teacher'],
  ['2026-12-23T15:15', 'squad_created', 'algebra-lab', 'teacher'],
];

/** One school day in a squad's first week, as the older events repeat it: five days of seven make up the 42. */
const DAY: readonly (readonly [time: string, kind: LogKind, by: LogRow[3]])[] = [
  ['16:10', 'session_ended', 'teacher'],
  ['15:25', 'file_shared', 'amina'],
  ['14:40', 'task_submitted', 'daniel'],
  ['12:05', 'file_shared', 'samuel'],
  ['11:30', 'task_assigned', 'teacher'],
  ['10:15', 'chat_opened', 'teacher'],
  ['09:20', 'member_added', 'teacher'],
];
const OLDER_DAYS = ['2026-12-22', '2026-12-21', '2026-12-20', '2026-12-19', '2026-12-18'] as const;
const ORDER = ['business-arithmetic', 'number-sense', 'data-explorers'] as const;
const OLDER: readonly LogRow[] = OLDER_DAYS.flatMap((day, d) => DAY.map(([time, kind, by], i): LogRow => [`${day}T${time}`, kind, ORDER[(d + i) % ORDER.length], by]));

const LOG = [...DRAWN, ...OLDER].map(([at, kind, squad, by], i) => ({
  id: `event-${i + 1}`,
  at: `${at}:00+03:00`,
  kind,
  squad,
  by: by === 'teacher' ? { name: teacher.name, short: teacher.short, face: teacher.face, learner: false } : { name: PEOPLE[by].name, short: PEOPLE[by].name, face: PEOPLE[by].face, learner: true },
  from: kind === 'chat_paused' ? ('open' as const) : kind === 'chat_opened' ? ('closed' as const) : null,
  to: kind === 'chat_paused' ? ('paused' as const) : kind === 'chat_opened' ? ('open' as const) : null,
  reason: kind === 'chat_paused' ? 'Discussion paused while a learner report is reviewed.' : '',
  case: kind === 'chat_paused' ? 'case-1' : '',
}));

/** What a new squad is made from: the marking sample's class, the term's topics, and Maple's own words for the rules. */
const ROSTER = {
  teacher: teacher.name,
  learners: markingWorkspace.learners.map(({ id, name, face }) => ({ id, name, face })),
  topics: [
    { name: 'Business Arithmetic', outcomes: ['Identify business expenditure', 'Calculate total business costs', 'Calculate percentage profit', 'Compare alternative investments'] },
    { name: 'Linear equations', outcomes: ['Form an equation from a situation', 'Solve an equation with one unknown'] },
    { name: 'Angles', outcomes: ['Measure and draw angles', 'Find unknown angles on a line and at a point'] },
    { name: 'Fractions', outcomes: ['Add and subtract fractions', 'Solve problems with fractions'] },
    { name: 'Statistics', outcomes: ['Collect and organise data', 'Draw and read charts'] },
  ],
  coModerators: ['Ms. Sarah Nambasa', 'Mr. Peter Okello'],
  rules: 'Be kind. Ask any question.\nExplain how you got your answer; do not only give it.\nDo not share phone numbers, addresses or photos of people.\nTell your teacher if something worries you.',
};

/** The learners of the squads, each with their id in the class list. */
const MEMBERS = (Object.keys(PEOPLE) as (keyof typeof PEOPLE)[]).map((key) => ({ key, id: markingWorkspace.learners.find((l) => l.name === FULL[key])?.id ?? key, ...PEOPLE[key] }));

/** The morning's class, whose learners are ready in squads as the Go API shares them: by name, in as few squads of 12 as hold them. */
const CAME = ROSTER.learners.slice(0, 15).map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
const OFFERS = [
  {
    session: 'percentages-in-the-market',
    title: 'Percentages in the market',
    topic: 'Business Arithmetic',
    when: 'Today, 10:00 AM',
    hasTopic: true,
    questions: ['Why do we divide by the cost price?', 'What is 15% of UGX 40,000?'],
    groups: [CAME.slice(0, 8), CAME.slice(8)],
  },
];

export const studySquads = {
  offers: OFFERS,
  roster: ROSTER,
  /** The day the sample is drawn on: the mockups' "Today, 24 Dec". */
  today: '2026-12-24',
  classes: ['Senior 1 East', 'Senior 1 West'],
  subjects: ['Mathematics'],
  teacher,
  squads: SQUADS,
  upcoming: { title: LIVE.title, squad: LIVE.squad, when: 'Today, 3:00 PM EAT', call: true },
  /** The time of the mockups' last event, in Kampala. */
  now: '2026-12-24T12:16:00Z',
  sessions: [
    { id: 'whole', squad: 'business-arithmetic', title: 'Percentage profit', question: 'A trader sells at 25% profit. Why is the cost price the whole?', start: { day: '2026-12-31', time: '16:00' }, minutes: 40, closes: { day: '2027-01-01', time: '18:00' }, call: false, answered: [], notYet: ['Daniel O.', 'Amina N.', 'Joel K.', 'Grace N.', 'Samuel O.'] },
    { id: 'larger', squad: 'number-sense', title: 'Fractions', question: 'Which is larger, 3/8 or 40%? Show two ways.', start: { day: '2026-12-24', time: '15:00' }, minutes: 40, closes: { day: '2026-12-25', time: '18:00' }, call: false, answered: ['Brian S.', 'Ruth A.'], notYet: ['Daniel O.', 'Grace N.', 'Samuel O.'] },
  ],
  cases: CASES,
  tasks: TASKS,
  live: LIVE,
  log: LOG,
  members: MEMBERS,
  rooms: squadRooms,
  library: squadLibrary,
} as const;
