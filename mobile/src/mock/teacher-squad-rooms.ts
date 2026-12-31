/**
 * Sample data for one squad's workspace on the teacher's Study Squads page. Edwin's specification of 24 Dec 2026 has no
 * picture of it, so the words are the mockups' where they show any (the reported messages, the roles, the files) and
 * Maple's own elsewhere. The marks are a check each learner did alone before the squad began and the latest since.
 */
type Who = 'teacher' | 'daniel' | 'amina' | 'joel' | 'grace' | 'samuel' | 'ruth' | 'brian';

interface Said {
  readonly id: number;
  readonly by: Who;
  readonly day?: string;
  readonly time: string;
  readonly text: string;
  readonly file?: string;
  readonly held?: boolean;
  readonly pinned?: boolean;
  readonly verified?: boolean;
  readonly correction?: string;
}

interface Room {
  readonly description: string;
  readonly objective: string;
  readonly outcomes: readonly string[];
  readonly start: string;
  readonly end: string;
  readonly coModerator: string;
  readonly roles: Readonly<Partial<Record<Who, string>>>;
  readonly said: readonly Said[];
  /** Who asks to join, on the day the sample is drawn. */
  readonly asking?: readonly { readonly by: Who; readonly time: string }[];
  readonly resources: readonly string[];
  readonly checks: { readonly before: string; readonly after: string; readonly max: number };
  /** Marks before and since; null where the check is not done, `helped` where it was not done alone. */
  readonly marks: Readonly<Partial<Record<Who, readonly [before: number | null, after: number | null, helped?: true]>>>;
}

export const squadRooms: Readonly<Record<string, Room>> = {
  'business-arithmetic': {
    description: 'We compare small business ideas and check each other’s costs.',
    objective: 'Every learner can work out the profit of a small business and say which idea is better, on their own.',
    outcomes: ['Calculate total business costs', 'Calculate percentage profit', 'Compare alternative investments'],
    start: '2026-12-14',
    end: '2027-01-29',
    coModerator: 'Ms. Sarah Nambasa',
    roles: { daniel: 'Coordinator', amina: 'Researcher', joel: 'Analyst', grace: 'Presenter', samuel: 'Reviewer' },
    said: [
      { id: 101, by: 'teacher', day: '2026-12-23', time: '4:05 PM', text: 'Which option earns more if transport costs rise? Show your working before you answer.', pinned: true },
      { id: 102, by: 'joel', day: '2026-12-23', time: '4:18 PM', text: 'Profit is what is left after every cost, so transport has to be counted too.', verified: true },
      { id: 103, by: 'samuel', day: '2026-12-23', time: '4:26 PM', text: 'So percentage profit is the profit divided by the selling price.', correction: 'Divide by the total cost, not the selling price: 5,000 ÷ 25,000 = 20%.' },
      { id: 5, by: 'amina', time: '3:01 PM', text: 'How do we know the price of beans this week?' },
      { id: 6, by: 'daniel', time: '3:04 PM', text: 'This page lists market prices: prices.example.org/kampala', held: true },
      { id: 104, by: 'grace', time: '3:09 PM', text: 'I asked at the market. A bag of beans is UGX 300,000 today.', file: 'Price survey.pdf' },
    ],
    resources: ['book-business', 'video-percentages', 'lesson-costs'],
    checks: { before: 'Costs and profit check 1', after: 'Costs and profit check 2', max: 10 },
    marks: { daniel: [6, 8], amina: [7, 9], joel: [4, 6], grace: [6, 6], samuel: [5, null] },
  },
  'algebra-lab': {
    description: 'We turn situations into equations and explain each step.',
    objective: 'Every learner can form and solve an equation with one unknown, and explain why each step is allowed.',
    outcomes: ['Form an equation from a situation', 'Solve an equation with one unknown'],
    start: '2026-12-23',
    end: '2027-01-22',
    coModerator: '',
    roles: { grace: 'Coordinator', joel: 'Analyst', amina: 'Presenter', brian: 'Reviewer' },
    said: [
      { id: 1, by: 'brian', time: '3:06 PM', text: 'Solve 2x + 6 = 14. What do you do first?' },
      { id: 2, by: 'grace', time: '3:10 PM', text: 'Why do we subtract 6 from both sides?' },
      { id: 3, by: 'joel', time: '3:11 PM', text: 'That’s so easy. Stop asking silly questions.', held: true },
      { id: 4, by: 'amina', time: '3:12 PM', text: 'It keeps the equation balanced. I can show you.' },
    ],
    asking: [{ by: 'ruth', time: '9:40 AM' }],
    resources: ['lesson-equations'],
    checks: { before: 'Equations check 1', after: 'Equations check 2', max: 10 },
    marks: { grace: [4, null], joel: [8, null], amina: [6, null], brian: [5, null] },
  },
  'geometry-circle': {
    description: 'We measure, draw and find angles around the school.',
    objective: 'Every learner can measure an angle and find an unknown one without help.',
    outcomes: ['Measure and draw angles', 'Find unknown angles on a line and at a point'],
    start: '2026-12-28',
    end: '',
    coModerator: '',
    roles: { samuel: 'Coordinator', ruth: 'Researcher', joel: 'Analyst', amina: 'Presenter', brian: 'Reviewer' },
    said: [],
    resources: [],
    checks: { before: 'Angles check', after: '', max: 10 },
    marks: { samuel: [5, null], ruth: [6, null], joel: [5, null], amina: [7, null], brian: [4, null] },
  },
  'number-sense': {
    description: 'We work with fractions of money, time and food.',
    objective: 'Every learner can add and subtract fractions and check the answer another way.',
    outcomes: ['Add and subtract fractions', 'Solve problems with fractions'],
    start: '2026-12-14',
    end: '2027-01-15',
    coModerator: 'Mr. Peter Okello',
    roles: {},
    said: [
      { id: 110, by: 'teacher', time: '9:45 AM', text: 'Welcome, Samuel. Start by telling the squad how you would share 3/4 of a cake among three people.', pinned: true },
      { id: 111, by: 'samuel', time: '9:58 AM', text: 'Each person gets 1/4, because three quarters is three pieces.', verified: true },
    ],
    resources: ['book-fractions', 'paper-fractions'],
    checks: { before: 'Fractions check 1', after: 'Fractions check 2', max: 20 },
    marks: { brian: [9, 13], daniel: [14, 16], ruth: [11, 11], grace: [10, 17, true], samuel: [null, null] },
  },
  'data-explorers': {
    description: 'We ask questions, collect answers and draw charts.',
    objective: 'Every learner can collect data, show it in a chart and say what it means.',
    outcomes: ['Collect and organise data', 'Draw and read charts'],
    start: '2026-12-16',
    end: '',
    coModerator: '',
    roles: {},
    said: [
      { id: 7, by: 'ruth', time: '2:48 PM', text: 'Has anyone drawn the bar chart for the survey?' },
      { id: 8, by: 'grace', time: '2:51 PM', text: 'I used this worksheet: Worksheet.pdf', held: true },
    ],
    resources: ['video-charts'],
    checks: { before: 'Charts check 1', after: 'Charts check 2', max: 10 },
    marks: { joel: [5, 7], grace: [7, 6], daniel: [6, 8], ruth: [6, null] },
  },
};

/** What the class's teacher can give a squad: books and videos, lessons already held, and past papers. */
export const squadLibrary = [
  { id: 'book-business', kind: 'book', title: 'Business Arithmetic', detail: 'Maple Mathematics, Senior 1, Chapter 9' },
  { id: 'book-fractions', kind: 'book', title: 'Fractions', detail: 'Maple Mathematics, Senior 1, Chapter 3' },
  { id: 'video-percentages', kind: 'video', title: 'Percentage profit, step by step', detail: '6 minutes' },
  { id: 'video-charts', kind: 'video', title: 'Which chart should I draw?', detail: '5 minutes' },
  { id: 'lesson-costs', kind: 'lesson', title: 'Counting every cost', detail: 'Recorded on 16 Dec' },
  { id: 'lesson-equations', kind: 'lesson', title: 'Keeping an equation balanced', detail: 'Recorded on 18 Dec' },
  { id: 'paper-business', kind: 'paper', title: 'Mathematics practice paper, items on profit and loss', detail: '4 items' },
  { id: 'paper-fractions', kind: 'paper', title: 'Mathematics practice paper, items on fractions', detail: '3 items' },
] as const;
