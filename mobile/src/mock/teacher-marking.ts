/**
 * Sample data for the teacher's marking workspace, from Edwin's design and mockup of 24 Dec 2026: the class's
 * submissions for "Starting a School Business", one learner's work with its assessment, the independence measures,
 * the follow-up plan and the assessment's history. It is the teacher's side of the learner's activity page
 * (learner-activity.ts), so the activity, its marks and the learner's answers are read from there and cannot drift.
 * The figures agree: 50 learners, 46 handed in (32 marked, 14 waiting) and 4 missing; Daniel's marks add to 16 of 20.
 * The class is the one the development database holds (api/cmd/seed-design). Its learners also stand where the learner's
 * page is drawn: Amina Nakato and Joel Kiggundu with both parts handed in, Brian Ssemakula with the first and Ruth Akello
 * with a draft. The class's study squads (teacher-squads.ts) are made of the same learners.
 */
import { activityPage } from './learner-activity';
import { photos } from './photos';

const a = (n: string): number => photos.activity[n];
const f = (n: string): number => photos.squadRoom[n];

export type MarkingStatus = 'assessed' | 'follow_up' | 'ai_ready' | 'resubmitted' | 'awaiting' | 'returned' | 'missing';

/** A photo for the learners the first page of the queue shows, and for those the study squads name. */
const FACES: Readonly<Record<string, number>> = {
  'Daniel Okello': photos.roles['daniel'],
  'Amina Namusoke': f('face-sarah'),
  'Joshua Kato': f('face-james'),
  'Grace Nakato': photos.teacherHome.grace,
  'Samuel Ouma': f('face-michael'),
  'Esther Achieng': photos.teacherHome.aisha,
  'David Mugisha': photos.teacherHome.emmanuel,
  'Amina Nakato': a('face-amina'),
  'Joel Kiggundu': a('face-joel'),
  'Ruth Akello': f('face-grace'),
  'Sarah Mugisha': f('face-aisha'),
  'Brian Ssemakula': f('face-james'),
};

/** The class: name, where the work stands, and the score once it is marked. The queue lists it by name, as the server does. */
const CLASS: readonly (readonly [name: string, status: MarkingStatus, score: number | null])[] = [
  ['Daniel Okello', 'assessed', 16],
  ['Amina Namusoke', 'assessed', 18],
  ['Joshua Kato', 'ai_ready', null],
  ['Grace Nakato', 'follow_up', 11],
  ['Samuel Ouma', 'resubmitted', null],
  ['Esther Achieng', 'awaiting', null],
  ['David Mugisha', 'missing', null],
  ['Amina Nakato', 'awaiting', null],
  ['Joel Kiggundu', 'awaiting', null],
  ['Ruth Akello', 'missing', null],
  ['Sarah Mugisha', 'assessed', 14],
  ['Brian Ssemakula', 'awaiting', null],
  ['Catherine Atim', 'assessed', 19],
  ['Denis Opio', 'assessed', 12],
  ['Doreen Nabirye', 'assessed', 16],
  ['Emmanuel Wasswa', 'follow_up', 9],
  ['Faith Akello', 'assessed', 18],
  ['Fred Lubega', 'assessed', 13],
  ['Gloria Namutebi', 'assessed', 17],
  ['Henry Okot', 'ai_ready', null],
  ['Irene Nansubuga', 'assessed', 15],
  ['Isaac Mutebi', 'assessed', 16],
  ['Janet Auma', 'assessed', 20],
  ['John Byaruhanga', 'follow_up', 10],
  ['Joan Kisakye', 'assessed', 14],
  ['Kevin Odongo', 'assessed', 17],
  ['Lilian Nakimuli', 'assessed', 17],
  ['Mark Tumusiime', 'assessed', 13],
  ['Mercy Apio', 'assessed', 18],
  ['Moses Kizito', 'ai_ready', null],
  ['Nancy Nabukenya', 'assessed', 16],
  ['Noah Ochan', 'assessed', 12],
  ['Olivia Namara', 'assessed', 19],
  ['Patrick Ssali', 'assessed', 15],
  ['Peace Kyomugisha', 'assessed', 15],
  ['Peter Walusimbi', 'awaiting', null],
  ['Rachel Adongo', 'assessed', 17],
  ['Ronald Mugabi', 'follow_up', 11],
  ['Rose Nalubega', 'assessed', 18],
  ['Simon Okiror', 'awaiting', null],
  ['Stella Nambi', 'assessed', 14],
  ['Stephen Kato', 'ai_ready', null],
  ['Sharon Tumusiime', 'assessed', 16],
  ['Timothy Wasswa', 'awaiting', null],
  ['Tracy Nakato', 'assessed', 13],
  ['Victor Ojok', 'resubmitted', null],
  ['Vivian Zawedde', 'missing', null],
  ['William Odeke', 'awaiting', null],
  ['Winnie Babirye', 'assessed', 15],
  ['Yusuf Ssebunya', 'missing', null],
];

const LEARNERS = CLASS.map(([name, status, score], i) => ({
  id: `learner-${i + 1}`,
  name,
  face: FACES[name] ?? null,
  status,
  score,
  submitted: status === 'missing' ? '' : status === 'resubmitted' ? '2026-12-26' : '2026-12-24',
}));

const work = activityPage.work;
const results = activityPage.results;

/**
 * The assessment's criteria as the marking mockup lists them, with the outcome each assesses and the level the teacher
 * gave on it: they are what the Evidence tab's competency list shows. Reflection assesses no curriculum outcome.
 */
const CRITERIA = [
  { name: 'Understanding', max: 3, suggested: 3, marks: 3, level: 'demonstrating', outcome: 'Identify business expenditure' },
  { name: 'Planning', max: 3, suggested: 3, marks: 3, level: 'demonstrating', outcome: 'Calculate total business costs' },
  { name: 'Calculations', max: 6, suggested: 4, marks: 4, level: 'developing', outcome: 'Calculate percentage profit' },
  { name: 'Justification', max: 4, suggested: 4, marks: 4, level: 'demonstrating', outcome: 'Compare alternative investments' },
  { name: 'Reflection', max: 2, suggested: 1, marks: 1, level: 'developing', outcome: '' },
  { name: 'Changed conditions', max: 2, suggested: 1, marks: 1, level: 'developing', outcome: 'Evaluate changing business conditions' },
] as const;

export const markingWorkspace = {
  id: activityPage.id,
  title: activityPage.title,
  classLabel: 'Senior 1 East',
  subject: activityPage.subject,
  kind: activityPage.kind,
  topic: activityPage.topic,
  marks: activityPage.marks,
  mode: 'Individual',
  guidance: 'Guided',
  art: activityPage.art,
  teacher: activityPage.teacher.name,
  /**
   * The marking guide: what each criterion looks for, as the activity sets it. The marking mockup names the second
   * part's criterion "Changed conditions"; the learner's page names it "Part 2 · Changed costs".
   */
  guide: activityPage.criteria.map((c) => {
    const name = c.name.startsWith('Part 2') ? 'Changed conditions' : c.name;
    return { name, marks: c.marks, look: c.look, outcome: CRITERIA.find((k) => k.name === name)?.outcome ?? '' };
  }),
  learners: [...LEARNERS].sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0)),
  /** The learner the mockup has open: Daniel Okello. */
  opens: LEARNERS[0].id,
  /** The work every submission in the sample shows: Daniel Okello's first answer, as his own page holds it. */
  submission: {
    attempt: 1,
    understanding: { question: 'What are you being asked to investigate?', answer: work.understand.task },
    plan: {
      strategy: 'Make a table',
      why: work.plan.why,
      steps: work.plan.steps,
      prediction: work.plan.prediction,
      changes: work.solve.changes.length,
      conclusion: work.solve.answers[4],
    },
    working: {
      table: {
        columns: ['Item', 'Maize', 'Beans'],
        rows: [
          ['Bags', '4', '3'],
          ['Cost', '340,000', '330,000'],
          ['Sales', '400,000', '390,000'],
          ['Profit', '60,000', '60,000'],
        ],
      },
      lines: [{ id: 'percentage-profit', label: 'calculation', text: '60,000 ÷ 390,000 × 100 = 15.38%', comments: ['Use total cost, not sales, as the denominator.'] }],
      notebook: 'Notebook page 1',
    },
    reflection: { prompt: 'Does your answer make sense?', answer: work.reflect.sense, assumptions: work.reflect.assumptions },
    partTwo: {
      change: 'Transport for beans rises from UGX 10,000 to UGX 15,000 per bag.',
      answers: activityPage.partTwo.questions.map((q, i) => {
        const given = activityPage.partTwo.answers[i];
        const figures = 'figures' in given ? Object.values(given.figures).join(' · ') : '';
        const choice = 'choice' in given ? `${given.choice}. ` : '';
        return { prompt: q.prompt, answer: figures || `${choice}${'text' in given ? given.text : ''}` };
      }),
    },
    evidence: [
      { id: 'e1', kind: 'image', title: 'Notebook page 1', meta: 'Photo · handed in with the work' },
      { id: 'e2', kind: 'doc', title: 'Comparison table', meta: 'Typed in the activity' },
    ],
  },
  /** Daniel Okello's assessment, as his own results page shows it. */
  assessment: {
    version: 1,
    released: true,
    aiReviewed: true,
    criteria: CRITERIA,
    feedback: results.feedback,
    observations: {
      strengths: ['Correctly identified the available capital.', 'Selected an appropriate comparison strategy.', 'Provided a justified recommendation.'],
      difficulties: ['Used sales revenue as the denominator when calculating percentage profit.', 'Did not fully consider unsold inventory.', 'Made an error when updating transport costs.'],
      interventions: ['Percentage profit revision.', 'Business expenditure practice.', 'Independent application assessment.'],
    },
  },
  competencies: [
    { outcome: 'Identify business expenditure', level: 'Demonstrating competency' },
    { outcome: 'Calculate total business costs', level: 'Demonstrating competency' },
    { outcome: 'Calculate percentage profit', level: 'Developing' },
    { outcome: 'Compare alternative investments', level: 'Demonstrating competency' },
    { outcome: 'Evaluate changing business conditions', level: 'Developing' },
  ],
  skills: [
    { skill: 'Critical thinking', evidence: 'Compared investment alternatives' },
    { skill: 'Problem-solving', evidence: 'Selected a comparison strategy' },
    { skill: 'Communication', evidence: 'Explained the recommendation' },
    { skill: 'Mathematical computation', evidence: 'Calculated expenditure' },
    { skill: 'Self-directed learning', evidence: 'Revised the initial approach' },
  ],
  independence: {
    level: 'Developing',
    measures: [
      { label: 'Independent tasks', short: 'Independent problem-solving', done: 3, of: 5, unit: 'tasks', onCard: true },
      { label: 'Strategy selection', short: 'Strategy selection', done: 4, of: 5, unit: 'tasks', onCard: false },
      { label: 'Self-correction', short: 'Self-correction', done: 2, of: 3, unit: 'opportunities', onCard: true },
      { label: 'New situations', short: 'Application to unfamiliar situations', done: 2, of: 4, unit: 'tasks', onCard: true },
    ],
    retention: 'Pending',
    latestSupport: 'Guided practice',
    dimensions: [
      { name: 'Task comprehension', asks: 'Can the learner interpret a task independently?', evidence: 'Shown in 3 of 3 activities' },
      { name: 'Strategy selection', asks: 'Can the learner choose an appropriate approach?', evidence: 'Shown in 4 of 5 tasks' },
      { name: 'Execution', asks: 'Can the learner complete the procedure?', evidence: 'Shown in 3 of 5 tasks' },
      { name: 'Error detection', asks: 'Can the learner identify mistakes?', evidence: 'Shown in 2 of 3 opportunities' },
      { name: 'Self-correction', asks: 'Can the learner correct mistakes?', evidence: 'Shown in 2 of 3 opportunities' },
      { name: 'Adaptability', asks: 'Can the learner change an ineffective strategy?', evidence: 'Not yet assessed' },
      { name: 'Knowledge transfer', asks: 'Can the learner apply knowledge in a new context?', evidence: 'Shown in 2 of 4 tasks' },
      { name: 'Retention', asks: 'Can the learner demonstrate learning after a delay?', evidence: 'Awaiting assessment' },
    ],
    history: [
      { activity: 'Introduction to profit', support: 'Teacher guided', result: '90%' },
      { activity: 'Business arithmetic exercise', support: 'Partially guided', result: '80%' },
      { activity: 'School business assignment', support: 'Independent', result: '80%' },
      { activity: 'Changed-condition challenge', support: 'Independent', result: '50%' },
      { activity: 'Follow-up assessment', support: 'Scheduled', result: '' },
    ],
  },
  /** What the teacher has set to follow this work, as the mockup's Follow-up card shows it. */
  followUps: [{ id: 'f1', title: 'Percentage profit practice', kind: 'Exercise', due: '2026-12-29', status: 'scheduled' }],
  /** The plan once the learner has worked through it and been reassessed: what the improvement results sit beside. */
  followUpsDone: [
    { id: 'f0', title: 'Percentage profit video', kind: 'Video lesson', due: '2026-12-26', status: 'completed' },
    { id: 'f1', title: 'Percentage profit practice', kind: 'Exercise', due: '2026-12-29', status: 'completed' },
    { id: 'f2', title: 'Study Squad discussion', kind: 'Study Squad', due: '2026-12-28', status: 'completed' },
    { id: 'f3', title: 'Independent assessment', kind: 'Independent reassessment', due: '2026-12-30', status: 'assessed' },
    { id: 'f4', title: 'Retention review', kind: 'Retention assessment', due: '2027-01-13', status: 'upcoming' },
  ],
  /** What the follow-up drawer opens with for this learner. */
  followUpPlan: {
    gap: {
      subtopic: 'Percentage profit',
      competency: 'Developing',
      difficulty: 'Incorrect percentage profit denominator',
      intervention: 'Targeted revision and independent practice',
    },
    resources: [
      { id: 'r1', title: 'Understanding Percentage Profit', kind: 'Video lesson', minutes: 8, why: 'Revises the correct denominator' },
      { id: 'r2', title: 'Business Arithmetic, pages 42–47', kind: 'Book or textbook', minutes: 15, why: 'Explains expenditure' },
      { id: 'r3', title: 'Profit and Loss Exercise', kind: 'Exercise', minutes: 10, why: 'Practises calculations' },
      { id: 'r4', title: 'Business Arithmetic Study Squad', kind: 'Study Squad', minutes: 30, why: 'Develops mathematical explanations' },
      { id: 'r5', title: 'Comparing Printing Suppliers', kind: 'Independent reassessment', minutes: 15, why: 'Tests independent application' },
    ],
    schedule: { start: '2026-12-26', deadline: '2026-12-29', reassessment: '2026-12-30', retention: '2027-01-13' },
    criteria: [
      'Correctly calculate total expenditure.',
      'Use the appropriate denominator.',
      'Explain the calculation independently.',
      'Apply the principle to an unfamiliar situation.',
      'Meet the approved assessment criteria.',
    ],
    toLearner: 'Review the percentage profit lesson and complete the five practice questions. You will then receive a different business problem to solve independently.',
    toParent: 'Please encourage Daniel to explain how transport costs affect profit. Ask him to demonstrate his method using a simple shopping example.',
  },
  /** How the reassessment compares, once the learner has done it. */
  improvement: {
    rows: [
      { name: 'Understanding', original: 100, followUp: 100 },
      { name: 'Planning', original: 100, followUp: 100 },
      { name: 'Calculations', original: 67, followUp: 83 },
      { name: 'Justification', original: 100, followUp: 100 },
      { name: 'Reflection', original: 50, followUp: 100 },
      { name: 'Independent application', original: 50, followUp: 100 },
    ],
    overall: { original: 80, followUp: 95 },
    summary: 'Daniel has demonstrated improvement in calculating percentage profit using total expenditure. He has successfully applied the concept to a different business scenario. A delayed retention assessment is recommended.',
  },
  history: [
    { date: '2026-12-24', event: 'Assignment submitted', by: 'Daniel Okello' },
    { date: '2026-12-24', event: 'AI marking suggestion generated', by: 'Maple' },
    { date: '2026-12-24', event: 'Assessment confirmed — 16/20', by: 'Mr Kato' },
    { date: '2026-12-24', event: 'Feedback released', by: 'Mr Kato' },
    { date: '2026-12-26', event: 'Follow-up assigned', by: 'Mr Kato' },
  ],
  /** What the history gains once the follow-up plan is done. */
  historyDone: [
    { date: '2026-12-27', event: 'Revision exercise completed', by: 'Daniel Okello' },
    { date: '2026-12-30', event: 'Independent reassessment completed', by: 'Daniel Okello' },
    { date: '2026-12-30', event: 'Reassessment marked', by: 'Mr Kato' },
    { date: '2027-01-13', event: 'Retention assessment scheduled', by: 'Maple' },
  ],
  /** The day the sample's teacher is marking on. */
  today: '2026-12-25',
} as const;
