/**
 * Sample data for the learner's activity page ("Starting a School Business"), from Edwin's design and six mockups of
 * 24 Dec 2026: the situation and its table, the second part, the squad's discussion, the marked result and the
 * improvement plan. The figures agree with each other: with UGX 400,000 the club affords four bags of maize
 * (4 × 85,000 = 340,000, profit 60,000) and three of beans (3 × 110,000 = 330,000, profit 60,000); when bean
 * transport rises to 15,000 the beans cost 345,000 and earn 45,000, which is 13.04%. api/cmd/seed-design stores it
 * at Maple Practice School, where the Senior 1 learner who signs in takes the place of the sample's learner (the
 * squad member the feedback is written to): the squad and the feedback carry that learner's own name there.
 */
import { photos } from './photos';

const a = (n: string): number => photos.activity[n];
const f = (n: string): number => photos.squadRoom[n];

const ugx = (amount: number) => ({ amount, currency: 'UGX' });

const teacher = { name: 'Mr Daniel Kato', role: 'Mathematics', face: a('teacher-kato') };

export const activityPage = {
  id: 'starting-a-school-business',
  subjectKey: 'mathematics',
  subject: 'Mathematics',
  kind: 'Activity of Integration',
  level: 'Senior 1 Mathematics',
  title: 'Starting a School Business',
  topic: 'Business Arithmetic',
  minutes: 45,
  marks: 20,
  /** Due on 28 December of the sample's year. */
  due: '2026-12-28T23:59:00+03:00',
  art: a('hero-stall'),
  situation: {
    text: 'Your school club has UGX 400,000 to invest in maize or beans. Which would you recommend? Pay transport from the same budget and buy whole bags only.',
    table: {
      title: 'Business details',
      columns: [
        { label: 'Maize', picture: a('maize') },
        { label: 'Beans', picture: a('beans') },
      ],
      rows: [
        { label: 'Purchase price per bag', short: 'Buy per bag', cells: [ugx(80000), ugx(100000)] },
        { label: 'Selling price per bag', short: 'Sell per bag', cells: [ugx(100000), ugx(130000)] },
        { label: 'Transport per bag', short: 'Transport', cells: [ugx(5000), ugx(10000)] },
        { label: 'Maximum demand', short: 'Demand', cells: [{ text: '5 bags' }, { text: '3 bags' }] },
      ],
    },
  },
  outcomes: ['Calculate total costs', 'Compare percentage profit', 'Justify a business decision'],
  criteria: [
    { name: 'Understanding', marks: 3, look: 'The task in your own words, with every limit that matters.' },
    { name: 'Planning', marks: 3, look: 'A method that compares the two businesses fairly.' },
    { name: 'Calculations', marks: 6, look: 'Total cost, revenue, profit and percentage profit for each option.' },
    { name: 'Justification', marks: 4, look: 'A recommendation your figures support.' },
    { name: 'Reflection', marks: 2, look: 'What you assumed and what could change your answer.' },
    { name: 'Part 2 · Changed costs', marks: 2, look: 'Your decision checked again when a cost changes.' },
  ],
  steps: [
    { key: 'understand', label: 'Understand', prompt: '' },
    { key: 'plan', label: 'Plan', prompt: '' },
    { key: 'solve', label: 'Solve', prompt: '' },
    { key: 'reflect', label: 'Reflect', prompt: '' },
  ],
  tasks: [
    'Calculate the total expenditure for each business option.',
    'Determine how many bags the club can purchase.',
    'Calculate the expected revenue and profit.',
    'Determine the percentage profit for each option.',
    'Recommend a business and justify your decision.',
  ],
  /** The learner's first answer as it stands once Part 1 is handed in, step by step. */
  work: {
    step: 'reflect',
    understand: {
      task: 'I need to compare maize and beans within our UGX 400,000 budget, including transport.',
      information: 'UGX 400,000 for stock and transport; whole bags only; demand of 5 bags of maize and 3 of beans.',
    },
    plan: {
      strategies: ['table', 'compare'],
      why: 'I’ll compare costs, sales and profit in a table.',
      steps: ['Find the cost of one bag with transport.', 'Find how many bags the budget and the demand allow.', 'Compare profit and percentage profit.'],
      prediction: 'Beans earn more per bag, so beans may win.',
    },
    solve: {
      answers: [
        'Maize: 85,000 per bag. Beans: 110,000 per bag.',
        'Maize: 4 bags (340,000). Beans: 3 bags (330,000).',
        'Maize: 400,000 − 340,000 = 60,000. Beans: 390,000 − 330,000 = 60,000.',
        'Maize: 60,000 ÷ 400,000 × 100 = 15%. Beans: 60,000 ÷ 390,000 × 100 = 15.38%.',
        'Beans: the same profit from less money spent.',
      ],
      changes: [],
      checks: ['units', 'calculations'],
    },
    reflect: { sense: 'Yes. Neither option spends more than UGX 400,000.', assumptions: 'Every bag is sold at the selling price.' },
  },
  teacher,
  squad: {
    slug: 'business-arithmetic',
    name: 'Business Arithmetic',
    members: [
      { name: 'Amina N.', face: a('face-amina'), online: true },
      { name: 'Joel K.', face: a('face-joel'), online: true },
      { name: 'Grace N.', face: photos.teacherHome.grace, online: false },
      // The learner who is signed in, with the photo the top bar shows.
      { name: 'Daniel O.', face: photos.roles['daniel'], online: true },
      { name: 'Samuel O.', face: f('face-michael'), online: false },
    ],
  },
  partTwo: {
    title: 'What if the cost changes?',
    intro: 'Transport for beans has increased. Your club still has UGX 400,000 to spend. All other conditions stay the same.',
    change: { picture: a('beans'), label: 'Transport per bag of beans', currency: 'UGX', from: 10000, to: 15000 },
    heading: 'Revisit your decision',
    questions: [
      { kind: 'text', prompt: 'Which calculations will change?', placeholder: 'Explain what changes and why...' },
      { kind: 'figures', prompt: 'Recalculate the profit for beans.', fields: [{ key: 'total_cost', label: 'Total cost (UGX)' }, { key: 'profit', label: 'Profit (UGX)' }] },
      { kind: 'choice', prompt: 'Would you keep your original recommendation?', options: ['Yes', 'No'], placeholder: 'Use your figures to justify your decision...' },
    ],
    tableNote: 'Prices in UGX before the change',
    /** The learner's answers as handed in, one for each question. */
    answers: [
      { text: 'Only the beans change. Each bag now costs 115,000 with transport, so their total cost and profit change.' },
      { figures: { total_cost: '345,000', profit: '45,000' } },
      { choice: 'No', text: 'Maize still earns 60,000 and beans now earn 45,000, so I would switch to maize.' },
    ],
  },
  discussion: {
    online: 3,
    pinned: { by: 'Mr Daniel Kato', face: a('face-kato'), text: 'Transport now costs UGX 15,000 per bag of beans. Would you change your recommendation? Why?' },
    messages: [
      { id: 1, author: 'Amina N.', face: a('face-amina'), teacher: false, time: '3:12 PM', text: 'I’d switch to maize. I got UGX 60,000 profit for maize and UGX 45,000 for beans.', file: 'My calculations.pdf', replies: [] },
      {
        id: 2,
        author: 'Joel K.',
        face: a('face-joel'),
        teacher: false,
        time: '3:14 PM',
        text: 'How did you get UGX 45,000 for beans?',
        file: '',
        replies: [{ id: 3, author: 'Amina N.', face: a('face-amina'), teacher: false, time: '3:16 PM', text: 'Each bag costs 115,000 including transport. We earn 15,000 per bag and sell three bags.', file: '', replies: [] }],
      },
      { id: 4, author: 'Mr Daniel Kato', face: a('face-kato'), teacher: true, time: '3:18 PM', text: 'Good reasoning. What if the club sells only two of the three bags?', file: '', replies: [] },
    ],
    live: { provider: 'Microsoft Teams', state: 'Live now', title: 'Comparing business choices', time: '3:00 – 3:45 PM EAT' },
    resources: [
      { icon: 'doc', title: 'Activity brief' },
      { icon: 'book', title: 'Business arithmetic notes' },
      { icon: 'playFill', title: 'Profit and loss revision' },
    ],
    nextStep: 'Summarise one idea that changed your thinking.',
  },
  results: {
    score: 16,
    max: 20,
    breakdown: [
      { name: 'Understanding', marks: 3, max: 3, note: 'You identified all the constraints.' },
      { name: 'Planning', marks: 3, max: 3, note: 'Clear comparison method.' },
      { name: 'Calculations', marks: 4, max: 6, note: 'Use total cost to find percentage profit.' },
      { name: 'Justification', marks: 4, max: 4, note: 'Your figures support your choice.' },
      { name: 'Reflection', marks: 1, max: 2, note: 'Consider the risk of unsold bags.' },
      { name: 'Part 2 · Changed costs', marks: 1, max: 2, note: 'Recheck the new transport cost.' },
    ],
    review: { title: 'Review your calculation', context: 'Beans · Part 2', line: 'UGX 45,000 profit ÷ UGX 345,000 cost × 100 = 13.04%' },
    feedback: 'Daniel, you made a strong case for maize. When you calculate percentage profit, divide by the full cost, including transport. How would selling one fewer bag change your decision?',
    reflectionPrompt: 'What would you do differently next time?',
    upNext: { title: 'Percentage profit practice', meta: '5 questions · 10 min' },
  },
  followUp: {
    focus: 'Calculate percentage profit using the full cost, including transport.',
    items: [
      { id: 1, icon: 'playFill', thumb: a('thumb-costs'), title: 'Review all business costs', meta: 'Video lesson · 8 min', note: '', state: 'completed', action: '', lockedText: '' },
      { id: 2, icon: 'calculator', thumb: null, title: 'Percentage profit practice', meta: '5 questions · 10 min', note: 'Practise choosing the right amount to divide by.', state: 'next', action: 'Start practice', lockedText: '' },
      { id: 3, icon: 'clipboardCheck', thumb: null, title: 'Independent check', meta: 'New scenario · 15 min', note: '', state: 'locked', action: '', lockedText: 'Opens after practice' },
    ],
    extras: [
      { id: 1, thumb: a('book-arithmetic'), title: 'Business Arithmetic', meta: 'Textbook · Pages 42–47' },
      { id: 2, thumb: a('thumb-profit'), title: 'Profit and loss explained', meta: 'Recorded lesson · 12 min' },
    ],
    independentCheck: 'Pending',
    skill: { name: 'Percentage profit', level: 'Developing' },
    guidance: 'Include transport in your costs. Then explain why you used that total.',
  },
} as const;
